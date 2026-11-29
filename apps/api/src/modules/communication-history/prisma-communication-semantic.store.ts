import { Injectable } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CommunicationSemanticStore } from './communication-history.semantic.store.js';
import type {
  CachedSemanticAssessment,
  SemanticAssessment,
  SemanticEvidence,
  SemanticHistoryCoverage,
  SemanticResearchContext,
  SemanticSourceMessage,
  SemanticDiagnostic,
} from './communication-history.semantic.types.js';

@Injectable()
export class PrismaCommunicationSemanticStore
  implements CommunicationSemanticStore
{
  constructor(private readonly prisma: PrismaService) {}

  async loadResearchContext(
    researchId: string,
  ): Promise<SemanticResearchContext | null> {
    const [research, accounts] = await Promise.all([
      this.prisma.research.findUnique({
        where: { id: researchId },
        select: {
          id: true,
          country: true,
          product: { select: { name: true, description: true } },
          communicationSettings: {
            select: { initialEmailSubject: true, initialEmailBody: true },
          },
          recipients: {
            select: {
              domain: true,
              companyName: true,
              primaryEmail: true,
              alternativeEmails: true,
            },
          },
        },
      }),
      this.prisma.emailAccount.findMany({
        select: { name: true, senderName: true, emailAddress: true },
      }),
    ]);

    if (research === null) return null;

    return {
      researchId: research.id,
      productName: research.product.name,
      productDescription: research.product.description,
      market: research.country,
      currentOfferSubject:
        research.communicationSettings?.initialEmailSubject ?? null,
      currentOfferBody:
        research.communicationSettings?.initialEmailBody ?? null,
      companies: research.recipients.map((recipient) => ({
        domain: recipient.domain,
        companyName: recipient.companyName ?? recipient.domain,
        primaryEmail: recipient.primaryEmail,
        alternativeEmails: recipient.alternativeEmails,
      })),
      accounts,
    };
  }

  async loadMessages(
    messageIds: readonly string[],
  ): Promise<SemanticSourceMessage[]> {
    if (messageIds.length === 0) return [];

    const messages = await this.prisma.communicationMessage.findMany({
      where: { id: { in: [...messageIds] } },
      select: {
        id: true,
        direction: true,
        subject: true,
        bodyStatus: true,
        bodyTruncated: true,
        bodyCiphertext: true,
        fromName: true,
        fromAddress: true,
        to: true,
        cc: true,
        sentAt: true,
        receivedAt: true,
      },
    });

    return messages.map((message) => ({
      id: message.id,
      direction: message.direction,
      subject: message.subject,
      bodyStatus: message.bodyStatus,
      bodyTruncated: message.bodyTruncated,
      bodyCiphertext: message.bodyCiphertext,
      fromName: message.fromName,
      fromAddress: message.fromAddress,
      to: participants(message.to),
      cc: participants(message.cc),
      sentAt: message.sentAt,
      receivedAt: message.receivedAt,
    }));
  }

  async findAssessment(
    researchId: string,
    companyDomain: string,
  ): Promise<CachedSemanticAssessment | null> {
    const row = await this.prisma.communicationSemanticAssessment.findUnique({
      where: {
        researchId_companyDomain: { researchId, companyDomain },
      },
    });

    if (row === null) return null;

    return {
      researchId: row.researchId,
      companyDomain: row.companyDomain,
      decision: row.decision,
      skipRecommendation: row.skipRecommendation,
      requiresOtherSafeguards: row.requiresOtherSafeguards,
      semanticEvaluated: row.semanticEvaluated,
      optOut: row.optOut,
      evidence: jsonArray<SemanticEvidence>(row.evidence),
      history: jsonObject<SemanticHistoryCoverage>(row.historyCoverage, {
        messageCount: 0,
        firstMessageAt: null,
        lastMessageAt: null,
        accountCount: 0,
        complete: false,
        truncated: true,
        limitations: [],
      }),
      diagnostics: jsonArray<SemanticDiagnostic>(row.diagnostics),
      inputFingerprint: row.inputFingerprint,
      model: row.model,
      promptVersion: row.promptVersion,
      contractVersion: row.contractVersion,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async saveAssessment(assessment: SemanticAssessment): Promise<void> {
    await this.prisma.communicationSemanticAssessment.upsert({
      where: {
        researchId_companyDomain: {
          researchId: assessment.researchId,
          companyDomain: assessment.companyDomain,
        },
      },
      create: {
        researchId: assessment.researchId,
        companyDomain: assessment.companyDomain,
        inputFingerprint: assessment.inputFingerprint,
        decision: assessment.decision,
        skipRecommendation: assessment.skipRecommendation,
        requiresOtherSafeguards: assessment.requiresOtherSafeguards,
        semanticEvaluated: assessment.semanticEvaluated,
        optOut: assessment.optOut.detected,
        model: assessment.model.model,
        promptVersion: assessment.model.promptVersion,
        contractVersion: assessment.model.contractVersion,
        evidence: jsonValue(assessment.evidence),
        historyCoverage: jsonValue(assessment.history),
        diagnostics: jsonValue(assessment.diagnostics),
      },
      update: {
        inputFingerprint: assessment.inputFingerprint,
        decision: assessment.decision,
        skipRecommendation: assessment.skipRecommendation,
        requiresOtherSafeguards: assessment.requiresOtherSafeguards,
        semanticEvaluated: assessment.semanticEvaluated,
        optOut: assessment.optOut.detected,
        model: assessment.model.model,
        promptVersion: assessment.model.promptVersion,
        contractVersion: assessment.model.contractVersion,
        evidence: jsonValue(assessment.evidence),
        historyCoverage: jsonValue(assessment.history),
        diagnostics: jsonValue(assessment.diagnostics),
      },
    });
  }
}

function participants(value: Prisma.JsonValue): {
  readonly name: string | null;
  readonly address: string;
}[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      return [];
    }
    const record = entry as { name?: unknown; address?: unknown };
    if (typeof record.address !== 'string') return [];
    return [
      {
        name: typeof record.name === 'string' ? record.name : null,
        address: record.address,
      },
    ];
  });
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function jsonArray<T>(value: Prisma.JsonValue): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function jsonObject<T>(value: Prisma.JsonValue, fallback: T): T {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as T)
    : fallback;
}
