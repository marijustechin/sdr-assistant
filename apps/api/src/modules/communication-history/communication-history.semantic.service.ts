import { createHash } from 'node:crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { CommunicationHistoryService } from './communication-history.service.js';
import {
  classifySemanticMessages,
  type SemanticChat,
} from './communication-history.semantic.classifier.js';
import type { CommunicationHistoryContract } from './communication-history.types.js';
import {
  collectKnownIdentities,
  detectOptOut,
  isCompleteBody,
  sanitizeReplyText,
  sanitizeSemanticText,
  SEMANTIC_MAX_MESSAGE_CHARS,
  SEMANTIC_MAX_OFFER_CHARS,
  SEMANTIC_MAX_TOTAL_CHARS,
} from './communication-history.sanitize.js';
import {
  classifyReply,
  REPLY_CONTRACT_VERSION,
  REPLY_MODEL,
  REPLY_PROMPT_VERSION,
} from './communication-reply.classifier.js';
import type { ReplyAssessment } from './communication-reply.types.js';
import {
  SEMANTIC_STORE,
  type CommunicationSemanticStore,
} from './communication-history.semantic.store.js';
import {
  SEMANTIC_CONTRACT_VERSION,
  SEMANTIC_MODEL,
  SEMANTIC_PROMPT_VERSION,
  SEMANTIC_PROVIDER,
  type SemanticAssessment,
  type SemanticDecision,
  type SemanticDiagnostic,
  type SemanticEvidence,
  type SemanticHistoryCoverage,
  type SemanticOptOut,
  type SemanticResearchContext,
  type SemanticSourceMessage,
} from './communication-history.semantic.types.js';

export const SEMANTIC_CHAT = 'SEMANTIC_CHAT';
export const SEMANTIC_CONTENT_CIPHER = 'SEMANTIC_CONTENT_CIPHER';

export interface SemanticContentCipher {
  decrypt(payload: Uint8Array): string;
}

const CACHEABLE: ReadonlySet<SemanticDecision> = new Set([
  'SAME_SUBJECT',
  'SIMILAR_SUBJECT',
  'DIFFERENT_SUBJECT',
  'UNCERTAIN',
]);

type PreparedAssessment = {
  readonly context: SemanticResearchContext;
  readonly history: SemanticHistoryCoverage;
  readonly optOut: SemanticOptOut;
  readonly messages: readonly {
    readonly messageId: string;
    readonly subject: string;
    readonly body: string;
  }[];
  readonly knownIdentities: readonly string[];
  readonly fingerprint: string;
  readonly currentOffer: { subject: string; body: string };
};

/**
 * Reusable semantic previous-contact classifier.
 *
 * It is deliberately not called by the mailbox scheduler, research flow or any
 * controller. SDR-012 must invoke `assessPreviousContact` explicitly after its
 * own freshness/safeguard checks. No sending or campaign decision is made here.
 */
@Injectable()
export class CommunicationHistorySemanticService {
  constructor(
    private readonly history: CommunicationHistoryService,
    @Inject(SEMANTIC_STORE)
    private readonly store: CommunicationSemanticStore,
    @Inject(SEMANTIC_CHAT)
    private readonly chat: SemanticChat,
    @Inject(SEMANTIC_CONTENT_CIPHER)
    private readonly cipher: SemanticContentCipher,
  ) {}

  async assessPreviousContact(input: {
    readonly researchId: string;
    readonly companyDomain: string;
    /**
     * Preloaded previous-contact contract. A bulk consumer such as first
     * contact loads it once for the whole batch instead of reloading the entire
     * research for every company. When omitted the service loads it itself.
     */
    readonly contract?: CommunicationHistoryContract;
  }): Promise<SemanticAssessment> {
    const companyDomain = normalizeDomain(input.companyDomain);
    const contract =
      input.contract ??
      (await this.history.getPreviousContactForResearch(input.researchId));
    const company = contract.companies.find(
      (candidate) => normalizeDomain(candidate.company.domain) === companyDomain,
    );

    if (company === undefined) {
      throw new NotFoundException(
        `Company ${input.companyDomain} is not in research ${input.researchId}`,
      );
    }

    const context = await this.store.loadResearchContext(input.researchId);
    if (context === null) {
      throw new NotFoundException(`Research ${input.researchId} not found`);
    }

    const outboundIds = company.previousOutbound.messages.map(
      (message) => message.messageId,
    );
    const inboundIds = company.associatedInbound.messages.map(
      (message) => message.messageId,
    );
    const sourceMessages = await this.store.loadMessages([
      ...new Set([...outboundIds, ...inboundIds]),
    ]);
    const messageById = new Map(
      sourceMessages.map((message) => [message.id, message]),
    );
    const historyBase: SemanticHistoryCoverage = {
      messageCount: outboundIds.length,
      firstMessageAt: null,
      lastMessageAt: null,
      accountCount: contract.coverage.accountCount,
      complete: true,
      truncated: false,
      limitations: contract.coverage.limitations,
    };

    const optOut = this.inspectOptOut(inboundIds, messageById);
    const knownIdentities = collectKnownIdentities(context, [
      ...messageById.values(),
    ]);
    const fingerprint = this.fingerprint(input.researchId, companyDomain, {
      productName: context.productName,
      productDescription: context.productDescription,
      market: context.market,
      currentOfferSubject: context.currentOfferSubject,
      currentOfferBody: context.currentOfferBody,
      outboundIds,
      outboundMessages: outboundIds.map((id) => messageById.get(id)),
      optOut,
      knownIdentities,
    });

    if (optOut.detected) {
      return this.assessment({
        researchId: input.researchId,
        companyDomain,
        decision: 'UNCERTAIN',
        semanticEvaluated: false,
        optOut,
        evidence: [],
        history: historyBase,
        diagnostics: [
          {
            code: 'OPT_OUT_OVERRIDE',
            message: 'An existing opt-out blocks first contact regardless of subject similarity.',
          },
        ],
        fingerprint,
      });
    }

    if (!optOut.checkComplete) {
      return this.invalid({
        researchId: input.researchId,
        companyDomain,
        optOut,
        history: { ...historyBase, complete: false },
        code: 'OPT_OUT_CHECK_INCOMPLETE',
        message: 'Opt-out evidence could not be checked because an associated inbound body was unavailable or truncated.',
        fingerprint,
      });
    }

    if (outboundIds.length === 0) {
      return this.assessment({
        researchId: input.researchId,
        companyDomain,
        decision: 'NO_EVIDENCE',
        semanticEvaluated: false,
        optOut,
        evidence: [],
        history: { ...historyBase, messageCount: 0, complete: true },
        diagnostics: [
          {
            code: 'NO_PREVIOUS_OUTBOUND',
            message: 'No previous outbound message was identified for this company.',
          },
        ],
        fingerprint,
      });
    }

    const prepared = this.prepare(
      input.researchId,
      companyDomain,
      context,
      outboundIds,
      messageById,
      optOut,
      fingerprint,
      historyBase,
    );

    if ('decision' in prepared) {
      return prepared;
    }

    const cached = await this.store.findAssessment(
      input.researchId,
      companyDomain,
    );
    if (
      cached !== null &&
      cached.inputFingerprint === prepared.fingerprint &&
      CACHEABLE.has(cached.decision) &&
      !cached.optOut &&
      cached.model === SEMANTIC_MODEL &&
      cached.promptVersion === SEMANTIC_PROMPT_VERSION &&
      cached.contractVersion === SEMANTIC_CONTRACT_VERSION
    ) {
      return {
        researchId: input.researchId,
        companyDomain,
        decision: cached.decision,
        skipRecommendation: cached.skipRecommendation,
        requiresOtherSafeguards: cached.requiresOtherSafeguards,
        semanticEvaluated: cached.semanticEvaluated,
        optOut: prepared.optOut,
        evidence: cached.evidence,
        history: cached.history,
        model: {
          provider: SEMANTIC_PROVIDER,
          model: SEMANTIC_MODEL,
          promptVersion: cached.promptVersion,
          contractVersion: cached.contractVersion,
        },
        diagnostics: [
          ...cached.diagnostics,
          { code: 'CACHE_HIT', message: 'A previous assessment with the same inputs was reused.' },
        ],
        inputFingerprint: cached.inputFingerprint,
        cached: true,
        evaluatedAt: cached.updatedAt.toISOString(),
      };
    }

    const classified = await classifySemanticMessages(this.chat, {
      currentProduct: {
        name: context.productName,
        description: prepared.context.productDescription,
        market: context.market,
      },
      currentOffer: prepared.currentOffer,
      messages: prepared.messages,
      knownIdentities: prepared.knownIdentities,
      historyComplete: prepared.history.complete,
    });

    if (classified.decision === 'INVALID') {
      return this.invalid({
        researchId: input.researchId,
        companyDomain,
        optOut,
        history: { ...prepared.history, complete: false },
        code: classified.diagnostics[0]?.code ?? 'SEMANTIC_INVALID',
        message:
          classified.diagnostics[0]?.message ??
          'The semantic classification was invalid.',
        fingerprint: prepared.fingerprint,
      });
    }

    const assessment = this.assessment({
      researchId: input.researchId,
      companyDomain,
      decision: classified.decision,
      semanticEvaluated: true,
      optOut,
      evidence: classified.evidence,
      history: prepared.history,
      diagnostics: classified.diagnostics,
      fingerprint: prepared.fingerprint,
    });

    if (CACHEABLE.has(assessment.decision)) {
      await this.store.saveAssessment(assessment);
    }

    return assessment;
  }

  private prepare(
    researchId: string,
    companyDomain: string,
    context: SemanticResearchContext,
    outboundIds: readonly string[],
    messageById: ReadonlyMap<string, SemanticSourceMessage>,
    optOut: SemanticOptOut,
    fingerprint: string,
    historyBase: SemanticHistoryCoverage,
  ): PreparedAssessment | SemanticAssessment {
    const known = collectKnownIdentities(
      context,
      [...messageById.values()],
    );
    const messages: {
      messageId: string;
      subject: string;
      body: string;
    }[] = [];
    let totalChars = 0;
    let first: Date | null = null;
    let last: Date | null = null;
    let usableBodies = 0;

    for (const messageId of outboundIds) {
      const message = messageById.get(messageId);
      if (message === undefined || !isCompleteBody(message)) {
        return this.invalid({
          researchId,
          companyDomain,
          optOut,
          history: { ...historyBase, complete: false },
          code: 'HISTORY_INCOMPLETE',
          message: 'A relevant outbound message body is unavailable, truncated or missing.',
          fingerprint,
        });
      }

      let body: string;
      try {
        body = this.cipher.decrypt(message.bodyCiphertext as Uint8Array);
      } catch {
        return this.invalid({
          researchId,
          companyDomain,
          optOut,
          history: { ...historyBase, complete: false },
          code: 'BODY_DECRYPTION_FAILED',
          message: 'A relevant outbound message body could not be decrypted.',
          fingerprint,
        });
      }

      const sanitizedBody = sanitizeSemanticText(
        body,
        known,
        SEMANTIC_MAX_MESSAGE_CHARS,
      );
      const sanitizedSubject = sanitizeSemanticText(
        message.subject,
        known,
        300,
      );

      if (
        sanitizedBody.piiFound ||
        sanitizedBody.truncated ||
        sanitizedSubject.piiFound ||
        sanitizedSubject.truncated
      ) {
        return this.invalid({
          researchId,
          companyDomain,
          optOut,
          history: { ...historyBase, complete: false, truncated: true },
          code: 'PRIVACY_OR_TRUNCATION_FAILURE',
          message: 'A relevant outbound message could not be safely sanitized or was truncated.',
          fingerprint,
        });
      }

      if (
        sanitizedBody.text.length >= 20 &&
        /\p{L}{3,}/u.test(sanitizedBody.text)
      ) {
        usableBodies += 1;
      }
      totalChars += sanitizedSubject.text.length + sanitizedBody.text.length;
      messages.push({
        messageId,
        subject: sanitizedSubject.text,
        body: sanitizedBody.text,
      });

      const at = message.sentAt ?? message.receivedAt;
      if (at !== null) {
        if (first === null || at.getTime() < first.getTime()) first = at;
        if (last === null || at.getTime() > last.getTime()) last = at;
      }
    }

    if (totalChars > SEMANTIC_MAX_TOTAL_CHARS) {
      return this.invalid({
        researchId,
        companyDomain,
        optOut,
        history: { ...historyBase, complete: false, truncated: true },
        code: 'HISTORY_TRUNCATED',
        message: 'The combined relevant history exceeds the safe semantic input limit.',
        fingerprint,
      });
    }
    if (usableBodies === 0) {
      return this.invalid({
        researchId,
        companyDomain,
        optOut,
        history: { ...historyBase, complete: false },
        code: 'NO_USABLE_BODY_EVIDENCE',
        message: 'No relevant outbound message supplied usable body evidence.',
        fingerprint,
      });
    }

    const rawOfferSubject = context.currentOfferSubject ?? '';
    const rawOfferBody = context.currentOfferBody ?? '';
    const offerSubject = sanitizeSemanticText(
      rawOfferSubject,
      known,
      SEMANTIC_MAX_OFFER_CHARS,
    );
    const offerBody = sanitizeSemanticText(
      rawOfferBody,
      known,
      SEMANTIC_MAX_OFFER_CHARS,
    );
    const productDescription = sanitizeSemanticText(
      context.productDescription,
      known,
      SEMANTIC_MAX_OFFER_CHARS,
    );

    if (
      offerSubject.piiFound ||
      offerSubject.truncated ||
      offerBody.piiFound ||
      offerBody.truncated ||
      productDescription.piiFound ||
      productDescription.truncated
    ) {
      return this.invalid({
        researchId,
        companyDomain,
        optOut,
        history: { ...historyBase, complete: false },
        code: 'CURRENT_CONTEXT_PRIVACY_FAILURE',
        message: 'The current product or offer context could not be safely sanitized.',
        fingerprint,
      });
    }

    return {
      context: {
        ...context,
        productDescription: productDescription.text,
      },
      history: {
        ...historyBase,
        messageCount: outboundIds.length,
        firstMessageAt: first?.toISOString() ?? null,
        lastMessageAt: last?.toISOString() ?? null,
        complete: true,
        truncated: false,
      },
      optOut,
      messages,
      knownIdentities: known,
      fingerprint,
      currentOffer: {
        subject: offerSubject.text,
        body: offerBody.text,
      },
    };
  }

  private inspectOptOut(
    inboundIds: readonly string[],
    messageById: ReadonlyMap<string, SemanticSourceMessage>,
  ): SemanticOptOut {
    const inbound: { id: string; body: string }[] = [];
    let checkComplete = true;

    for (const messageId of inboundIds) {
      const message = messageById.get(messageId);
      if (message === undefined || !isCompleteBody(message)) {
        checkComplete = false;
        continue;
      }
      try {
        inbound.push({
          id: messageId,
          body: this.cipher.decrypt(message.bodyCiphertext as Uint8Array),
        });
      } catch {
        checkComplete = false;
      }
    }

    const detected = detectOptOut(inbound);
    return {
      detected: detected.detected,
      checkComplete,
      messageIds: detected.messageIds,
      reasonCodes: detected.reasonCodes,
    };
  }

  private fingerprint(
    researchId: string,
    companyDomain: string,
    input: {
      readonly productName: string;
      readonly productDescription: string;
      readonly market: string;
      readonly currentOfferSubject: string | null;
      readonly currentOfferBody: string | null;
      readonly outboundIds: readonly string[];
      readonly outboundMessages: readonly (SemanticSourceMessage | undefined)[];
      readonly optOut: SemanticOptOut;
      readonly knownIdentities: readonly string[];
    },
  ): string {
    const messageFingerprints = input.outboundIds
      .map((id, index) => ({ id, message: input.outboundMessages[index] }))
      .sort((left, right) => left.id.localeCompare(right.id))
      .map(({ id, message }) => ({
        id,
        subject: message?.subject ?? null,
        body:
          message?.bodyCiphertext === null ||
          message?.bodyCiphertext === undefined
            ? null
            : createHash('sha256')
                .update(Buffer.from(message.bodyCiphertext))
                .digest('hex'),
        bodyStatus: message?.bodyStatus ?? null,
        bodyTruncated: message?.bodyTruncated ?? null,
      }));

    return createHash('sha256')
      .update(
        JSON.stringify({
          version: 'semantic-input-v1',
          researchId,
          companyDomain,
          model: SEMANTIC_MODEL,
          promptVersion: SEMANTIC_PROMPT_VERSION,
          contractVersion: SEMANTIC_CONTRACT_VERSION,
          productName: input.productName,
          productDescription: input.productDescription,
          market: input.market,
          currentOfferSubject: input.currentOfferSubject,
          currentOfferBody: input.currentOfferBody,
          messages: messageFingerprints,
          sanitizerVersion: 'privacy-v1',
          knownIdentities: [...input.knownIdentities].sort(),
          optOut: {
            detected: input.optOut.detected,
            checkComplete: input.optOut.checkComplete,
            messageIds: [...input.optOut.messageIds].sort(),
          },
        }),
      )
      .digest('hex');
  }

  private assessment(input: {
    researchId: string;
    companyDomain: string;
    decision: SemanticDecision;
    semanticEvaluated: boolean;
    optOut: SemanticOptOut;
    evidence: readonly SemanticEvidence[];
    history: SemanticHistoryCoverage;
    diagnostics: readonly SemanticDiagnostic[];
    fingerprint: string;
  }): SemanticAssessment {
    const skipRecommendation =
      input.optOut.detected ||
      ['SAME_SUBJECT', 'SIMILAR_SUBJECT', 'UNCERTAIN', 'INVALID'].includes(
        input.decision,
      );
    return {
      researchId: input.researchId,
      companyDomain: normalizeDomain(input.companyDomain),
      decision: input.decision,
      skipRecommendation,
      requiresOtherSafeguards:
        !input.optOut.detected &&
        (input.decision === 'DIFFERENT_SUBJECT' ||
          input.decision === 'NO_EVIDENCE'),
      semanticEvaluated: input.semanticEvaluated,
      optOut: input.optOut,
      evidence: input.evidence,
      history: input.history,
      model: {
        provider: SEMANTIC_PROVIDER,
        model: SEMANTIC_MODEL,
        promptVersion: SEMANTIC_PROMPT_VERSION,
        contractVersion: SEMANTIC_CONTRACT_VERSION,
      },
      diagnostics: input.diagnostics,
      inputFingerprint: input.fingerprint,
      cached: false,
      evaluatedAt: new Date().toISOString(),
    };
  }

  private invalid(input: {
    researchId: string;
    companyDomain: string;
    optOut: SemanticOptOut;
    history: SemanticHistoryCoverage;
    code: string;
    message: string;
    fingerprint: string;
  }): SemanticAssessment {
    return this.assessment({
      researchId: input.researchId,
      companyDomain: input.companyDomain,
      decision: 'INVALID',
      semanticEvaluated: false,
      optOut: input.optOut,
      evidence: [],
      history: input.history,
      diagnostics: [{ code: input.code, message: input.message }],
      fingerprint: input.fingerprint,
    });
  }

  /**
   * Interprets one linked inbound reply. The body is decrypted and cleaned
   * here; the caller only supplies the association context. A deterministic
   * multilingual opt-out check runs before the model and is returned even when
   * the model fails, so a clear refusal is never lost to a provider error.
   */
  async assessReply(input: {
    readonly researchId: string;
    readonly messageId: string;
    readonly companyName: string;
    readonly productName: string;
    readonly outboundSubject: string | null;
  }): Promise<ReplyAssessment> {
    const context = await this.store.loadResearchContext(input.researchId);
    const messages = await this.store.loadMessages([input.messageId]);
    const message = messages[0];

    if (context === null || message === undefined) {
      return {
        ok: false,
        failureCode: 'SOURCE_MESSAGE_UNAVAILABLE',
        deterministicOptOut: false,
        optOutReasonCodes: [],
        fromAddress: message?.fromAddress ?? null,
      };
    }

    if (
      message.direction !== 'INBOUND' ||
      !isCompleteBody(message) ||
      message.bodyCiphertext === null
    ) {
      return {
        ok: false,
        failureCode: 'REPLY_BODY_UNAVAILABLE',
        deterministicOptOut: false,
        optOutReasonCodes: [],
        fromAddress: message.fromAddress,
      };
    }

    let body: string;

    try {
      body = this.cipher.decrypt(message.bodyCiphertext);
    } catch {
      return {
        ok: false,
        failureCode: 'REPLY_BODY_UNAVAILABLE',
        deterministicOptOut: false,
        optOutReasonCodes: [],
        fromAddress: message.fromAddress,
      };
    }

    const knownIdentities = collectKnownIdentities(context, [message]);
    const sanitized = sanitizeReplyText(body, knownIdentities);

    if (sanitized.text === '' || sanitized.truncated) {
      return {
        ok: false,
        failureCode:
          sanitized.text === '' ? 'EMPTY_REPLY' : 'REPLY_BODY_TRUNCATED',
        deterministicOptOut: false,
        optOutReasonCodes: [],
        fromAddress: message.fromAddress,
      };
    }

    const deterministic = detectOptOut([
      { id: message.id, body: sanitized.text },
    ]);
    const result = await classifyReply(this.chat, {
      companyName: input.companyName,
      productName: input.productName,
      outboundSubject: input.outboundSubject,
      replySubject: message.subject,
      body: sanitized.text,
      knownIdentities,
    });

    if (!result.ok) {
      return {
        ok: false,
        failureCode: result.failureCode,
        deterministicOptOut: deterministic.detected,
        optOutReasonCodes: deterministic.reasonCodes,
        fromAddress: message.fromAddress,
      };
    }

    return {
      ok: true,
      category: result.category,
      summary: result.summary,
      optOut: result.optOut || deterministic.detected,
      optOutScope:
        result.optOut && result.optOutScope === 'DOMAIN'
          ? 'DOMAIN'
          : 'EMAIL',
      fromAddress: message.fromAddress,
      model: REPLY_MODEL,
      promptVersion: REPLY_PROMPT_VERSION,
      contractVersion: REPLY_CONTRACT_VERSION,
      deterministicOptOut: deterministic.detected,
      optOutReasonCodes: deterministic.reasonCodes,
    };
  }
}

function normalizeDomain(value: string): string {
  return value.trim().toLowerCase().replace(/\.$/, '');
}
