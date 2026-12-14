import type { Logger } from '@nestjs/common';

import {
  normalizeAddress,
  normalizeDomain,
} from '../communication-history/communication-history.addresses.js';
import type {
  CommunicationHistoryContract,
  PreviousContactCompany,
} from '../communication-history/communication-history.types.js';
import type { OutreachMessageBuilder } from '../outreach-email/outreach-message.builder.js';
import type {
  ComposedOutreachEmail,
  OutreachAttachment,
} from '../outreach-email/outreach-email.types.js';

import {
  comparePriorProducts,
  companyForDomain,
  eligibilityForInboundOnly,
  eligibilityFromSemanticAssessment,
  SAME_PRODUCT_OUTCOME,
  type EligibilityOutcome,
} from './first-contact.eligibility.js';
import type {
  FirstContactBodyCipher,
  FirstContactDeliveryPort,
  FirstContactHistoryPort,
  FirstContactMailboxPort,
  FirstContactMessageIds,
  FirstContactPolicyGate,
  FirstContactSemanticPort,
} from './first-contact.ports.js';
import type { FirstContactOptions } from './first-contact.options.js';
import type { FirstContactStore } from './first-contact.store.js';
import type {
  CoverageSnapshot,
  EmailAccountSnapshot,
  MailboxCoverage,
  RecipientEvidence,
  RecipientPolicyEvidence,
  RecipientRecord,
  ResearchCommunicationSettingsSnapshot,
  SemanticAssessmentView,
} from './first-contact.types.js';

/** Everything the preflight and send routines need, resolved once. */
export type FirstContactDeps = {
  readonly store: FirstContactStore;
  readonly mailbox: FirstContactMailboxPort;
  readonly history: FirstContactHistoryPort;
  readonly semantic: FirstContactSemanticPort;
  readonly delivery: FirstContactDeliveryPort;
  readonly policy: FirstContactPolicyGate;
  readonly messageIds: FirstContactMessageIds;
  readonly cipher: FirstContactBodyCipher;
  readonly options: FirstContactOptions;
  readonly builder: OutreachMessageBuilder;
  readonly logger: Logger;
};

export const SUPPRESSED_OUTCOME: EligibilityOutcome = {
  status: 'SKIPPED',
  decision: 'SUPPRESSED',
  skipReason: 'SUPPRESSED',
};

export const OPTED_OUT_OUTCOME: EligibilityOutcome = {
  status: 'SKIPPED',
  decision: 'SUPPRESSED',
  skipReason: 'OPTED_OUT',
};

export const UNVERIFIABLE_OUTCOME: EligibilityOutcome = {
  status: 'SKIPPED',
  decision: 'INVALID',
  skipReason: 'PREVIOUS_CONTACT_UNVERIFIABLE',
};

export const NO_EVIDENCE_OUTCOME: EligibilityOutcome = {
  status: 'ELIGIBLE',
  decision: 'NO_EVIDENCE',
  skipReason: null,
};

export const POLICY_BLOCKED_OUTCOME: EligibilityOutcome = {
  status: 'SKIPPED',
  decision: 'INVALID',
  skipReason: 'POLICY_BLOCKED',
};

export const ADDRESS_INVALID_OUTCOME: EligibilityOutcome = {
  status: 'SKIPPED',
  decision: 'INVALID',
  skipReason: 'ADDRESS_INVALID',
};

export const FIRST_CONTACT_COVERAGE_LIMITATIONS = [
  'Only synchronized mailbox messages are indexed; other mailboxes, unsynchronized periods and SMTP-only sends may be absent.',
  'No identified previous contact is not proof that a company has never been contacted; the known Consolva example remains a false negative.',
  'Raw inbound replies are not classified as commercial responses.',
] as const;

export function recipientAddresses(recipient: RecipientRecord): string[] {
  const addresses = new Set<string>();

  for (const candidate of [
    recipient.primaryEmail,
    ...recipient.alternativeEmails,
  ]) {
    const address = normalizeAddress(candidate);
    if (address !== null) addresses.add(address);
  }

  return [...addresses];
}

export function recipientDomain(recipient: RecipientRecord): string {
  return normalizeDomain(recipient.domain) ?? recipient.domain.trim().toLowerCase();
}

/** Normalized domain of a policy-selected delivery address. */
export function addressDomain(address: string): string {
  const at = address.lastIndexOf('@');

  return at <= 0
    ? ''
    : (normalizeDomain(address.slice(at + 1)) ??
        address.slice(at + 1).trim().toLowerCase());
}

/** The only recipient evidence a policy may use; no message bodies or secrets. */
export function recipientPolicyEvidence(
  recipient: RecipientRecord,
): RecipientPolicyEvidence {
  return {
    recipientId: recipient.id,
    domain: recipient.domain,
    queuePrimaryEmail: recipient.queuePrimaryEmail,
    primaryEmail: recipient.primaryEmail,
    selectionReason: recipient.selectionReason,
    companyName: recipient.companyName,
    legalName: recipient.legalName,
    country: recipient.country,
    qualificationDecision: recipient.qualificationDecision,
    profileAssociation: recipient.profileAssociation,
    profile: recipient.profile,
    stage05: recipient.stage05 ?? null,
  };
}

export function buildCoverageSnapshot(input: {
  readonly coverage: MailboxCoverage;
  readonly acknowledgedAt: Date | null;
  readonly now: Date;
  readonly contract?: CommunicationHistoryContract;
}): CoverageSnapshot {
  return {
    capturedAt: input.now.toISOString(),
    complete: input.coverage.complete,
    accounts: input.coverage.accounts,
    messageCount: input.contract?.coverage.messageCount ?? null,
    threadCount: input.contract?.coverage.threadCount ?? null,
    outboundCount: input.contract?.coverage.outboundCount ?? null,
    inboundCount: input.contract?.coverage.inboundCount ?? null,
    firstMessageAt: input.contract?.coverage.firstMessageAt ?? null,
    lastMessageAt: input.contract?.coverage.lastMessageAt ?? null,
    limitations: [
      ...FIRST_CONTACT_COVERAGE_LIMITATIONS,
      ...(input.contract?.coverage.limitations ?? []),
    ],
    acknowledgedAt: input.acknowledgedAt?.toISOString() ?? null,
  };
}

/**
 * Persists an evidence-derived opt-out at the scope it was expressed at: the
 * exact sender address. It never infers a domain-wide refusal. A semantic
 * classification can add such an entry but can never remove one.
 */
export type OptOutSuppressionDeps = Pick<
  FirstContactDeps,
  'history' | 'store' | 'logger'
>;

export async function persistOptOutSuppressions(
  deps: OptOutSuppressionDeps,
  assessment: SemanticAssessmentView,
  fallbackAddress?: string,
): Promise<void> {
  if (!assessment.optOut) return;

  const senders = await deps.history.getMessageSenders(
    assessment.optOutMessageIds,
  );
  const handled = new Set<string>();

  for (const [messageId, rawAddress] of senders) {
    const address = normalizeAddress(rawAddress);
    if (address === null || handled.has(address)) continue;

    handled.add(address);
    await deps.store.createSuppression({
      scope: 'EMAIL',
      value: address,
      reason: 'OPT_OUT',
      note: null,
      sourceMessageId: messageId,
    });
  }

  if (handled.size === 0 && fallbackAddress !== undefined) {
    const address = normalizeAddress(fallbackAddress);

    if (address !== null) {
      await deps.store.createSuppression({
        scope: 'EMAIL',
        value: address,
        reason: 'OPT_OUT',
        note: 'Opt-out evidence could not be mapped to a sender; the recipient address was suppressed.',
        sourceMessageId: assessment.optOutMessageIds[0] ?? null,
      });
      handled.add(address);
    }
  }

  if (handled.size !== assessment.optOutMessageIds.length) {
    deps.logger.warn(
      `Opt-out evidence for ${assessment.optOutMessageIds.length} message(s) resolved to ${handled.size} address(es).`,
    );
  }
}

export async function applyEligibilityDecision(
  deps: FirstContactDeps,
  recipient: RecipientRecord,
  outcome: EligibilityOutcome,
  evidence: RecipientEvidence | null,
): Promise<void> {
  await deps.store.applyRecipientDecision(recipient.id, outcome.status, {
    decision: outcome.decision,
    skipReason: outcome.skipReason,
    evidenceSignature: evidence?.signature ?? null,
    evidenceMessageIds: evidence?.messageIds ?? [],
  });
}

export type Reassessment = {
  readonly outcome: EligibilityOutcome;
  readonly evidence: RecipientEvidence;
};

function noEvidenceOrUnverifiable(
  evidence: RecipientEvidence,
): EligibilityOutcome {
  return evidence.outboundCount > 0 || evidence.inboundCount > 0
    ? UNVERIFIABLE_OUTCOME
    : NO_EVIDENCE_OUTCOME;
}

/**
 * Rebuilds the eligibility decision from fresh authoritative history. Used only
 * when the send path detects that the relevant communication changed since the
 * decision was made, so the expensive contract reload is not on the hot path.
 */
export async function reassessRecipient(
  deps: FirstContactDeps,
  input: {
    readonly researchId: string;
    readonly recipient: RecipientRecord;
    readonly productId: string;
  },
): Promise<Reassessment> {
  const addresses = recipientAddresses(input.recipient);
  const domain = recipientDomain(input.recipient);
  const contract = await deps.history.getContract(input.researchId);
  const evidence = await deps.history.getRecipientEvidence({
    addresses,
    domain,
  });
  const priorProducts = await deps.history.getPriorProducts({
    addresses,
    domain,
  });
  const priorProduct = comparePriorProducts(
    priorProducts,
    input.productId,
  );

  const company: PreviousContactCompany | undefined = companyForDomain(
    contract,
    domain,
  );

  if (priorProduct === 'SAME') {
    return { outcome: SAME_PRODUCT_OUTCOME, evidence };
  }

  if (
    company === undefined ||
    (!company.previousOutbound.identified &&
      !company.associatedInbound.identified)
  ) {
    return {
      outcome:
        priorProduct === 'DIFFERENT'
          ? {
              status: 'ELIGIBLE',
              decision: 'DIFFERENT_PRODUCT',
              skipReason: null,
            }
          : noEvidenceOrUnverifiable(evidence),
      evidence,
    };
  }

  const assessment = await deps.semantic.assess({
    researchId: input.researchId,
    companyDomain: domain,
    contract,
  });

  if (assessment.optOut) {
    await persistOptOutSuppressions(
      deps,
      assessment,
      input.recipient.primaryEmail,
    );

    return { outcome: OPTED_OUT_OUTCOME, evidence };
  }

  if (company.previousOutbound.identified) {
    return {
      outcome: eligibilityFromSemanticAssessment(assessment, priorProduct),
      evidence,
    };
  }

  return { outcome: eligibilityForInboundOnly(assessment), evidence };
}

/** Builds the message handed to the transport; the Message-ID is pre-generated. */
export function composeOutreachMessage(input: {
  readonly builder: OutreachMessageBuilder;
  readonly account: EmailAccountSnapshot;
  readonly settings: ResearchCommunicationSettingsSnapshot;
  readonly recipient: RecipientRecord;
  readonly attachments: readonly OutreachAttachment[];
  readonly messageId: string;
  readonly footer: string | null;
}): ComposedOutreachEmail {
  return input.builder.build({
    senderName: input.account.senderName,
    senderEmail: input.account.emailAddress,
    recipient: input.recipient.primaryEmail,
    subject: input.settings.subject ?? '',
    body: input.settings.body ?? '',
    signature: {
      greeting: input.account.signatureName,
      companyName: input.account.signatureCompany,
      phone: input.account.signaturePhone,
      website: input.account.signatureWebsite,
      whatsapp: input.account.signatureWhatsapp,
      text: input.account.signatureText,
    },
    ...(input.footer === null ? {} : { footer: input.footer }),
    attachments: input.attachments,
    messageId: `<${input.messageId}>`,
  });
}
