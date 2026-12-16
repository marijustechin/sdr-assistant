import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

import type {
  AttemptOutcome,
  AttemptRecord,
  AttachmentContent,
  EmailAccountSnapshot,
  ExecutionRecord,
  FirstContactDecision,
  FirstContactStartMode,
  FirstContactStatus,
  LaunchContext,
  OutboundMessageInput,
  ProfileAssociation,
  QualificationDecision,
  RecipientCounts,
  RecipientProfileEvidence,
  RecipientRecord,
  RecipientSelectionReason,
  RecipientSkipReason,
  RecipientStatus,
  SuppressionReason,
  SuppressionRecord,
  SuppressionScope,
} from './first-contact.types.js';
import {
  parseRecipientProfiles,
  parseStage05Evidence,
  profileAssociation,
} from './first-contact.profile.js';
import { validateQueueAgainstRun } from './communication-validation.js';
import { ownerIdentityFromAccount } from './first-contact.owner.js';
import {
  contactDiscoveryActivationBlockers,
  contactDiscoveryActivationMessage,
} from './first-contact.contact-discovery.js';
import type {
  BeginSendAttemptInput,
  CreateExecutionInput,
  CreateSuppressionInput,
  ExecutionPatch,
  FinishSendAttemptInput,
  FirstContactStore,
  RecipientPatch,
  UpdateProgressInput,
} from './first-contact.store.js';

/**
 * Structural row shapes. The Prisma client returns these exact fields, so the
 * mappers stay decoupled from the generated payload generics.
 */
type ExecutionRow = {
  readonly id: string;
  readonly researchId: string;
  readonly emailAccountId: string;
  readonly status: FirstContactStatus;
  readonly startMode: FirstContactStartMode;
  readonly scheduledAt: Date;
  readonly intervalMinutes: number;
  readonly policyVersion: string;
  readonly queueSourceRunId: string | null;
  readonly coverageSnapshot: unknown;
  readonly coverageAcknowledgedAt: Date | null;
  readonly inputFingerprint: string | null;
  readonly preflightCompletedAt: Date | null;
  readonly historyRefreshedAt: Date | null;
  readonly startedAt: Date | null;
  readonly lastProgressAt: Date | null;
  readonly nextSendAt: Date | null;
  readonly stoppedAt: Date | null;
  readonly completedAt: Date | null;
  readonly failureCode: string | null;
  readonly leaseToken: string | null;
  readonly leaseUntil: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

type RecipientRow = {
  readonly id: string;
  readonly researchId: string;
  readonly sourceRunId: string;
  readonly sourceResultId: string;
  readonly sourceCompanyIndex: number;
  readonly domain: string;
  readonly companyName: string | null;
  readonly primaryEmail: string;
  readonly alternativeEmails: string[];
  readonly selectionReason: RecipientSelectionReason;
  readonly status: RecipientStatus;
  readonly decision: FirstContactDecision | null;
  readonly skipReason: RecipientSkipReason | null;
  readonly evidenceSignature: string | null;
  readonly evidenceMessageIds: string[];
  readonly lastAttemptAt: Date | null;
  readonly attemptCount: number;
};

type QualificationEvidenceRow = {
  readonly id: string;
  readonly domain: string;
  readonly companyName: string | null;
  readonly legalName: string | null;
  readonly country: string | null;
  readonly decision: QualificationDecision;
  readonly checks: unknown;
  readonly metadata: unknown;
};

type AttemptRow = {
  readonly id: string;
  readonly executionId: string;
  readonly recipientId: string;
  readonly emailAccountId: string;
  readonly recipientAddress: string;
  readonly recipientDomain: string;
  readonly rfcMessageId: string;
  readonly outcome: AttemptOutcome;
  readonly failureCode: string | null;
  readonly failureMessage: string | null;
  readonly attemptedAt: Date;
  readonly completedAt: Date | null;
  readonly createdAt: Date;
};

type SuppressionRow = {
  readonly id: string;
  readonly scope: SuppressionScope;
  readonly value: string;
  readonly reason: SuppressionReason;
  readonly note: string | null;
  readonly sourceMessageId: string | null;
  readonly createdAt: Date;
};

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function toExecution(row: ExecutionRow): ExecutionRecord {
  return {
    id: row.id,
    researchId: row.researchId,
    emailAccountId: row.emailAccountId,
    status: row.status,
    startMode: row.startMode,
    scheduledAt: row.scheduledAt,
    intervalMinutes: row.intervalMinutes,
    policyVersion: row.policyVersion,
    queueSourceRunId: row.queueSourceRunId,
    coverageSnapshot: row.coverageSnapshot,
    coverageAcknowledgedAt: row.coverageAcknowledgedAt,
    inputFingerprint: row.inputFingerprint,
    preflightCompletedAt: row.preflightCompletedAt,
    historyRefreshedAt: row.historyRefreshedAt,
    startedAt: row.startedAt,
    lastProgressAt: row.lastProgressAt,
    nextSendAt: row.nextSendAt,
    stoppedAt: row.stoppedAt,
    completedAt: row.completedAt,
    failureCode: row.failureCode,
    leaseToken: row.leaseToken,
    leaseUntil: row.leaseUntil,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toRecipient(
  row: RecipientRow,
  qualification: QualificationEvidenceRow | null,
  profile: RecipientProfileEvidence | null,
  association: ProfileAssociation,
): RecipientRecord {
  return {
    id: row.id,
    researchId: row.researchId,
    sourceRunId: row.sourceRunId,
    sourceCompanyIndex: row.sourceCompanyIndex,
    domain: row.domain,
    companyName: row.companyName,
    primaryEmail: row.primaryEmail,
    queuePrimaryEmail: row.primaryEmail,
    alternativeEmails: row.alternativeEmails,
    selectionReason: row.selectionReason,
    legalName: qualification?.legalName ?? null,
    country: qualification?.country ?? null,
    qualificationDecision: qualification?.decision ?? null,
    profileAssociation: association,
    profile,
    stage05:
      qualification === null
        ? null
        : parseStage05Evidence({
            companyName: qualification.companyName,
            checks: qualification.checks,
            metadata: qualification.metadata,
          }),
    status: row.status,
    decision: row.decision,
    skipReason: row.skipReason,
    evidenceSignature: row.evidenceSignature,
    evidenceMessageIds: row.evidenceMessageIds,
    lastAttemptAt: row.lastAttemptAt,
    attemptCount: row.attemptCount,
  };
}

function toAttempt(row: AttemptRow): AttemptRecord {
  return {
    id: row.id,
    executionId: row.executionId,
    recipientId: row.recipientId,
    emailAccountId: row.emailAccountId,
    recipientAddress: row.recipientAddress,
    recipientDomain: row.recipientDomain,
    rfcMessageId: row.rfcMessageId,
    outcome: row.outcome,
    failureCode: row.failureCode,
    failureMessage: row.failureMessage,
    attemptedAt: row.attemptedAt,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
  };
}

function toSuppression(row: SuppressionRow): SuppressionRecord {
  return {
    id: row.id,
    scope: row.scope,
    value: row.value,
    reason: row.reason,
    note: row.note,
    sourceMessageId: row.sourceMessageId,
    createdAt: row.createdAt,
  };
}

function toAccount(row: {
  id: string;
  name: string;
  emailAddress: string;
  senderName: string;
  enabled: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: 'TLS' | 'STARTTLS';
  smtpUsername: string;
  smtpPasswordEncrypted: string;
  smtpVerificationStatus: 'NOT_TESTED' | 'VERIFIED' | 'FAILED';
  signatureName: string | null;
  signatureCompany: string | null;
  signaturePhone: string | null;
  signatureWebsite: string | null;
  signatureWhatsapp: string | null;
  signatureText: string | null;
}): EmailAccountSnapshot {
  return {
    id: row.id,
    name: row.name,
    emailAddress: row.emailAddress,
    senderName: row.senderName,
    enabled: row.enabled,
    smtpHost: row.smtpHost,
    smtpPort: row.smtpPort,
    smtpSecurity: row.smtpSecurity,
    smtpUsername: row.smtpUsername,
    smtpPasswordEncrypted: row.smtpPasswordEncrypted,
    smtpVerificationStatus: row.smtpVerificationStatus,
    signatureName: row.signatureName,
    signatureCompany: row.signatureCompany,
    signaturePhone: row.signaturePhone,
    signatureWebsite: row.signatureWebsite,
    signatureWhatsapp: row.signatureWhatsapp,
    signatureText: row.signatureText,
  };
}

function executionData(
  patch: ExecutionPatch,
): Prisma.ResearchFirstContactExecutionUpdateManyMutationInput {
  const data: Prisma.ResearchFirstContactExecutionUpdateManyMutationInput = {};

  if (patch.startMode !== undefined) data.startMode = patch.startMode;
  if (patch.scheduledAt !== undefined) data.scheduledAt = patch.scheduledAt;
  if (patch.intervalMinutes !== undefined) {
    data.intervalMinutes = patch.intervalMinutes;
  }
  if (patch.queueSourceRunId !== undefined) {
    data.queueSourceRunId = patch.queueSourceRunId;
  }
  if (patch.coverageSnapshot !== undefined) {
    data.coverageSnapshot = patch.coverageSnapshot as Prisma.InputJsonValue;
  }
  if (patch.coverageAcknowledgedAt !== undefined) {
    data.coverageAcknowledgedAt = patch.coverageAcknowledgedAt;
  }
  if (patch.inputFingerprint !== undefined) {
    data.inputFingerprint = patch.inputFingerprint;
  }
  if (patch.preflightCompletedAt !== undefined) {
    data.preflightCompletedAt = patch.preflightCompletedAt;
  }
  if (patch.historyRefreshedAt !== undefined) {
    data.historyRefreshedAt = patch.historyRefreshedAt;
  }
  if (patch.startedAt !== undefined) data.startedAt = patch.startedAt;
  if (patch.lastProgressAt !== undefined) {
    data.lastProgressAt = patch.lastProgressAt;
  }
  if (patch.nextSendAt !== undefined) data.nextSendAt = patch.nextSendAt;
  if (patch.stoppedAt !== undefined) data.stoppedAt = patch.stoppedAt;
  if (patch.completedAt !== undefined) data.completedAt = patch.completedAt;
  if (patch.failureCode !== undefined) data.failureCode = patch.failureCode;
  if (patch.leaseToken !== undefined) data.leaseToken = patch.leaseToken;
  if (patch.leaseUntil !== undefined) data.leaseUntil = patch.leaseUntil;

  return data;
}

function recipientData(
  patch: RecipientPatch,
): Prisma.ResearchRecipientUpdateManyMutationInput {
  const data: Prisma.ResearchRecipientUpdateManyMutationInput = {};

  if (patch.decision !== undefined) data.decision = patch.decision;
  if (patch.skipReason !== undefined) data.skipReason = patch.skipReason;
  if (patch.evidenceSignature !== undefined) {
    data.evidenceSignature = patch.evidenceSignature;
  }
  if (patch.evidenceMessageIds !== undefined) {
    data.evidenceMessageIds = [...patch.evidenceMessageIds];
  }
  if (patch.lastAttemptAt !== undefined) {
    data.lastAttemptAt = patch.lastAttemptAt;
  }
  if (patch.attemptCount !== undefined) {
    data.attemptCount = patch.attemptCount;
  }

  return data;
}

function outboundMessageData(
  input: OutboundMessageInput,
): Prisma.CommunicationMessageCreateInput {
  return {
    emailAccount: { connect: { id: input.emailAccountId } },
    source: 'SMTP_SEND',
    direction: 'OUTBOUND',
    identityKey: input.identityKey,
    rfcMessageId: input.rfcMessageId,
    threadKey: input.threadKey,
    inReplyTo: null,
    references: [],
    subject: input.subject,
    fromName: input.fromName,
    fromAddress: input.fromAddress,
    to: [
      { name: null, address: input.toAddress },
    ] as unknown as Prisma.InputJsonValue,
    cc: [] as unknown as Prisma.InputJsonValue,
    replyTo: [] as unknown as Prisma.InputJsonValue,
    sentAt: input.sentAt,
    receivedAt: null,
    folderRole: null,
    folderPath: null,
    uidValidity: null,
    uid: null,
    sizeBytes: null,
    hasAttachments: input.attachmentCount > 0,
    attachmentCount: input.attachmentCount,
    attachments: input.attachments as unknown as Prisma.InputJsonValue,
    bodyStatus: 'PARSED',
    bodyFormat: 'TEXT_PLAIN',
    bodyCiphertext: Buffer.from(input.bodyCiphertext),
    bodyChars: input.bodyChars,
    bodyTruncated: false,
  };
}

/**
 * Prisma adapter of the first-contact store.
 *
 * The duplicate-critical operations use conditional `updateMany` writes and
 * transactions, so the database — not an in-process flag — is the fence. All
 * message bodies written here are already encrypted.
 */
@Injectable()
export class PrismaFirstContactStore implements FirstContactStore {
  constructor(private readonly prisma: PrismaService) {}

  async loadLaunchContext(researchId: string): Promise<LaunchContext> {
    const research = await this.prisma.research.findUnique({
      where: { id: researchId },
      select: { id: true, status: true, country: true, productId: true },
    });

    if (research === null) {
      throw new NotFoundException(`Research ${researchId} not found`);
    }

    const [
      settings,
      execution,
      recipientCount,
      latestPublishedRun,
      latestContactDiscoveryRun,
      activeContactDiscovery,
    ] = await Promise.all([
      this.prisma.researchCommunicationSettings.findUnique({
        where: { researchId },
        select: {
          emailAccountId: true,
          initialEmailSubject: true,
          initialEmailBody: true,
          recipientQueueSourceRunId: true,
        },
      }),
      this.prisma.researchFirstContactExecution.findUnique({
        where: { researchId },
      }),
      this.prisma.researchRecipient.count({ where: { researchId } }),
      this.prisma.leadQualificationRun.findFirst({
        where: { researchId, publishedAt: { not: null } },
        orderBy: { publishedAt: 'desc' },
        select: {
          id: true,
          qualificationVersion: true,
          technicalFailureCount: true,
        },
      }),
      this.prisma.leadQualificationRun.findFirst({
        where: { researchId },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      }),
      this.prisma.leadQualificationRun.findFirst({
        where: {
          researchId,
          status: { in: ['QUEUED', 'RUNNING'] },
        },
        select: { id: true },
      }),
    ]);

    const emailAccountId = settings?.emailAccountId ?? null;
    const queueSourceRunId = settings?.recipientQueueSourceRunId ?? null;

    const [account, attachments, queueRecipientCount] = await Promise.all([
      emailAccountId === null
        ? Promise.resolve(null)
        : this.prisma.emailAccount.findUnique({
            where: { id: emailAccountId },
          }),
      this.prisma.researchAttachment.findMany({
        where: { researchId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          filename: true,
          mimeType: true,
          sizeBytes: true,
          sha256: true,
        },
      }),
      queueSourceRunId === null
        ? Promise.resolve(0)
        : this.prisma.researchRecipient.count({
            where: { researchId, sourceRunId: queueSourceRunId },
          }),
    ]);

    const queueSourceRun =
      queueSourceRunId === null
        ? null
        : await this.prisma.leadQualificationRun.findUnique({
            where: { id: queueSourceRunId },
            select: { qualificationVersion: true },
          });

    const [queueRecipients, queueResults] =
      queueSourceRunId === null
        ? [[], []]
        : await Promise.all([
            this.prisma.researchRecipient.findMany({
              where: { researchId, sourceRunId: queueSourceRunId },
              select: {
                sourceResultId: true,
                primaryEmail: true,
                alternativeEmails: true,
              },
            }),
            this.prisma.leadQualificationResult.findMany({
              where: { runId: queueSourceRunId },
              select: { id: true, decision: true, metadata: true },
            }),
          ]);

    const queueValidation = validateQueueAgainstRun({
      runVersion: queueSourceRun?.qualificationVersion ?? null,
      latestPublishedRunId: latestPublishedRun?.id ?? null,
      queueSourceRunId,
      owner: ownerIdentityFromAccount(
        account === null
          ? null
          : {
              emailAddress: account.emailAddress,
              signatureCompany: account.signatureCompany,
            },
      ),
      recipients: queueRecipients,
      results: queueResults.map((result) => ({
        id: result.id,
        decision: result.decision,
        metadata: result.metadata,
      })),
    });

    return {
      research: {
        id: research.id,
        status: research.status,
        country: research.country,
        productId: research.productId,
      },
      settings:
        settings === null
          ? null
          : {
              emailAccountId: settings.emailAccountId,
              subject: settings.initialEmailSubject,
              body: settings.initialEmailBody,
              queueSourceRunId: settings.recipientQueueSourceRunId,
            },
      account: account === null ? null : toAccount(account),
      attachments,
      recipientCount,
      queueRecipientCount,
      latestPublishedRunId: latestPublishedRun?.id ?? null,
      latestPublishedRunVersion:
        latestPublishedRun?.qualificationVersion ?? null,
      latestContactDiscoveryRunId: latestContactDiscoveryRun?.id ?? null,
      publishedContactDiscoveryTechnicalFailureCount:
        latestPublishedRun?.technicalFailureCount ?? 0,
      queueSourceRunVersion: queueSourceRun?.qualificationVersion ?? null,
      contactDiscoveryActiveRunId: activeContactDiscovery?.id ?? null,
      queueValidation,
      execution: execution === null ? null : toExecution(execution),
    };
  }

  async findExecution(researchId: string): Promise<ExecutionRecord | null> {
    const row = await this.prisma.researchFirstContactExecution.findUnique({
      where: { researchId },
    });

    return row === null ? null : toExecution(row);
  }

  async createExecution(
    input: CreateExecutionInput,
  ): Promise<ExecutionRecord> {
    try {
      const row = await this.prisma.$transaction(async (transaction) => {
        await this.assertActivationAllowed(transaction, input);

        return transaction.researchFirstContactExecution.create({
          data: {
            researchId: input.researchId,
            emailAccountId: input.emailAccountId,
            status: 'SCHEDULED',
            startMode: input.startMode,
            scheduledAt: input.scheduledAt,
            intervalMinutes: input.intervalMinutes,
            policyVersion: input.policyVersion,
            queueSourceRunId: input.queueSourceRunId,
            coverageAcknowledgedAt: input.coverageAcknowledgedAt,
          },
        });
      });

      return toExecution(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A first-contact execution already exists for this research.',
        );
      }

      throw error;
    }
  }

  async resetExecution(
    executionId: string,
    input: CreateExecutionInput,
  ): Promise<ExecutionRecord | null> {
    const updated = await this.prisma.$transaction(async (transaction) => {
      await this.assertActivationAllowed(transaction, input);

      return transaction.researchFirstContactExecution.updateMany({
        where: {
          id: executionId,
          status: { in: ['COMPLETED', 'CANCELLED', 'FAILED'] },
        },
        data: {
          status: 'SCHEDULED',
          startMode: input.startMode,
          scheduledAt: input.scheduledAt,
          intervalMinutes: input.intervalMinutes,
          policyVersion: input.policyVersion,
          queueSourceRunId: input.queueSourceRunId,
          coverageAcknowledgedAt: input.coverageAcknowledgedAt,
          inputFingerprint: null,
          preflightCompletedAt: null,
          historyRefreshedAt: null,
          startedAt: null,
          lastProgressAt: null,
          nextSendAt: null,
          stoppedAt: null,
          completedAt: null,
          failureCode: null,
          leaseToken: null,
          leaseUntil: null,
        },
      });
    });

    if (updated.count !== 1) return null;

    const row = await this.prisma.researchFirstContactExecution.findUnique({
      where: { id: executionId },
    });

    return row === null ? null : toExecution(row);
  }

  /**
   * Serializes communication activation with Contact Discovery rerun creation
   * and resume claims. The research row lock is the same fence used by both
   * Contact Discovery transactions.
   */
  private async assertActivationAllowed(
    transaction: Prisma.TransactionClient,
    input: CreateExecutionInput,
  ): Promise<void> {
    await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM researches WHERE id = ${input.researchId} FOR UPDATE
    `;

    const activeDiscovery = await transaction.leadQualificationRun.findFirst({
      where: {
        researchId: input.researchId,
        status: { in: ['QUEUED', 'RUNNING'] },
      },
      select: { id: true },
    });
    const latestContactDiscovery =
      await transaction.leadQualificationRun.findFirst({
        where: { researchId: input.researchId },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
    const latestPublished = await transaction.leadQualificationRun.findFirst({
      where: { researchId: input.researchId, publishedAt: { not: null } },
      orderBy: { publishedAt: 'desc' },
      select: { id: true, technicalFailureCount: true },
    });

    const blockers = contactDiscoveryActivationBlockers({
      activeRunId: activeDiscovery?.id ?? null,
      latestRunId: latestContactDiscovery?.id ?? null,
      latestPublishedRunId: latestPublished?.id ?? null,
      publishedTechnicalFailureCount:
        latestPublished?.technicalFailureCount ?? 0,
    });
    if (blockers.length > 0) {
      throw new ConflictException(contactDiscoveryActivationMessage(blockers[0]));
    }

    if (
      latestPublished === null ||
      latestPublished.id !== input.queueSourceRunId
    ) {
      throw new ConflictException(
        'The prepared recipient queue is not from the latest published Contact Discovery run.',
      );
    }
  }

  async transitionExecution(
    executionId: string,
    from: readonly FirstContactStatus[],
    to: FirstContactStatus,
    patch: ExecutionPatch = {},
  ): Promise<boolean> {
    const updated = await this.prisma.researchFirstContactExecution.updateMany({
      where: { id: executionId, status: { in: [...from] } },
      data: { ...executionData(patch), status: to },
    });

    return updated.count === 1;
  }

  async acquireExecutionLease(
    executionId: string,
    token: string,
    now: Date,
    until: Date,
  ): Promise<boolean> {
    const updated = await this.prisma.researchFirstContactExecution.updateMany({
      where: {
        id: executionId,
        status: { in: ['SCHEDULED', 'PREFLIGHT', 'RUNNING'] },
        OR: [
          { leaseToken: null },
          { leaseUntil: null },
          { leaseUntil: { lt: now } },
        ],
      },
      data: { leaseToken: token, leaseUntil: until },
    });

    return updated.count === 1;
  }

  async releaseExecutionLease(
    executionId: string,
    token: string,
  ): Promise<void> {
    await this.prisma.researchFirstContactExecution.updateMany({
      where: { id: executionId, leaseToken: token },
      data: { leaseToken: null, leaseUntil: null },
    });
  }

  async listRunnableExecutions(
    now: Date,
    limit: number,
  ): Promise<ExecutionRecord[]> {
    const rows = await this.prisma.researchFirstContactExecution.findMany({
      where: {
        AND: [
          {
            OR: [
              { status: 'SCHEDULED', scheduledAt: { lte: now } },
              { status: 'PREFLIGHT' },
              {
                status: 'RUNNING',
                OR: [
                  { nextSendAt: null },
                  { nextSendAt: { lte: now } },
                ],
              },
            ],
          },
          {
            OR: [
              { leaseToken: null },
              { leaseUntil: null },
              { leaseUntil: { lt: now } },
            ],
          },
        ],
      },
      orderBy: [{ scheduledAt: 'asc' }, { nextSendAt: 'asc' }],
      take: limit,
    });

    return rows.map(toExecution);
  }

  async loadRecipients(researchId: string): Promise<RecipientRecord[]> {
    const rows = await this.prisma.researchRecipient.findMany({
      where: { researchId },
      orderBy: { sourceCompanyIndex: 'asc' },
    });
    const qualifications = await this.loadQualificationEvidence(
      rows.map((row) => row.sourceResultId),
    );
    const profiles = await this.loadProfileEvidence(researchId);

    return rows.map((row) => {
      const qualification = qualifications.get(row.sourceResultId) ?? null;
      const profile = profiles.get(row.sourceCompanyIndex) ?? null;
      const association = profileAssociation({
        profileDomain: profile?.domain ?? null,
        recipientDomain: row.domain,
        qualificationDomain: qualification?.domain ?? null,
      });

      return toRecipient(row, qualification, profile, association);
    });
  }

  async nextEligibleRecipient(
    researchId: string,
  ): Promise<RecipientRecord | null> {
    const row = await this.prisma.researchRecipient.findFirst({
      where: { researchId, status: 'ELIGIBLE' },
      orderBy: { sourceCompanyIndex: 'asc' },
    });

    if (row === null) return null;

    const qualifications = await this.loadQualificationEvidence([
      row.sourceResultId,
    ]);
    const profiles = await this.loadProfileEvidence(researchId);
    const qualification = qualifications.get(row.sourceResultId) ?? null;
    const profile = profiles.get(row.sourceCompanyIndex) ?? null;
    const association = profileAssociation({
      profileDomain: profile?.domain ?? null,
      recipientDomain: row.domain,
      qualificationDomain: qualification?.domain ?? null,
    });

    return toRecipient(row, qualification, profile, association);
  }

  private async loadProfileEvidence(
    researchId: string,
  ): Promise<Map<number, RecipientProfileEvidence | null>> {
    const research = await this.prisma.research.findUnique({
      where: { id: researchId },
      select: { result: true },
    });

    if (research === null) return new Map();

    return new Map(parseRecipientProfiles(research.result).entries());
  }

  private async loadQualificationEvidence(
    sourceResultIds: readonly string[],
  ): Promise<Map<string, QualificationEvidenceRow>> {
    const ids = [...new Set(sourceResultIds.filter((id) => id !== ''))];

    if (ids.length === 0) return new Map();

    const rows = await this.prisma.leadQualificationResult.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        domain: true,
        companyName: true,
        legalName: true,
        country: true,
        decision: true,
        checks: true,
        metadata: true,
      },
    });

    return new Map(rows.map((row) => [row.id, row]));
  }

  async applyRecipientDecision(
    recipientId: string,
    status: 'ELIGIBLE' | 'SKIPPED',
    patch: RecipientPatch,
  ): Promise<boolean> {
    const updated = await this.prisma.researchRecipient.updateMany({
      where: {
        id: recipientId,
        status: { notIn: ['SENDING', 'SENT', 'UNCERTAIN'] },
      },
      data: { ...recipientData(patch), status },
    });

    return updated.count === 1;
  }

  async transitionRecipient(
    recipientId: string,
    from: readonly RecipientStatus[],
    to: RecipientStatus,
    patch: RecipientPatch = {},
  ): Promise<boolean> {
    const updated = await this.prisma.researchRecipient.updateMany({
      where: { id: recipientId, status: { in: [...from] } },
      data: { ...recipientData(patch), status: to },
    });

    return updated.count === 1;
  }

  async resetRecipientsForRestart(researchId: string): Promise<number> {
    const updated = await this.prisma.researchRecipient.updateMany({
      where: {
        researchId,
        status: { notIn: ['SENDING', 'SENT', 'UNCERTAIN'] },
      },
      data: {
        status: 'PREPARED',
        decision: null,
        skipReason: null,
        evidenceSignature: null,
        evidenceMessageIds: [],
      },
    });

    return updated.count;
  }

  async countRecipients(researchId: string): Promise<RecipientCounts> {
    const counts: RecipientCounts = {
      PREPARED: 0,
      ELIGIBLE: 0,
      SENDING: 0,
      SENT: 0,
      SKIPPED: 0,
      FAILED: 0,
      UNCERTAIN: 0,
    };

    const grouped = await this.prisma.researchRecipient.groupBy({
      by: ['status'],
      where: { researchId },
      _count: { _all: true },
    });

    for (const group of grouped) {
      counts[group.status] = group._count._all;
    }

    return counts;
  }

  async recoverStaleSends(input: {
    readonly now: Date;
    readonly maxAgeMs: number;
    readonly executionId?: string;
  }): Promise<{ readonly attempts: number; readonly recipients: number }> {
    const cutoff = new Date(input.now.getTime() - input.maxAgeMs);
    const stale = await this.prisma.researchFirstContactSend.findMany({
      where: {
        outcome: 'SENDING',
        attemptedAt: { lt: cutoff },
        ...(input.executionId === undefined
          ? {}
          : { executionId: input.executionId }),
      },
      select: {
        id: true,
        executionId: true,
        recipientId: true,
      },
    });

    let attempts = 0;
    let recipients = 0;

    for (const row of stale) {
      const recorded = await this.prisma.$transaction(async (transaction) => {
        const updated = await transaction.researchFirstContactSend.updateMany({
          where: { id: row.id, outcome: 'SENDING' },
          data: {
            outcome: 'UNCERTAIN',
            failureCode: 'SEND_INTERRUPTED',
            failureMessage:
              'The send was interrupted; delivery is unknown and it will not be retried automatically.',
            completedAt: input.now,
          },
        });

        if (updated.count !== 1) return { attempt: false, recipient: false };

        const recipient = await transaction.researchRecipient.updateMany({
          where: { id: row.recipientId, status: 'SENDING' },
          data: { status: 'UNCERTAIN', lastAttemptAt: input.now },
        });

        const execution =
          await transaction.researchFirstContactExecution.findUnique({
            where: { id: row.executionId },
            select: { intervalMinutes: true },
          });

        if (execution !== null) {
          await transaction.researchFirstContactExecution.updateMany({
            where: { id: row.executionId, status: 'RUNNING' },
            data: {
              nextSendAt: new Date(
                input.now.getTime() + execution.intervalMinutes * 60_000,
              ),
              lastProgressAt: input.now,
            },
          });
        }

        return { attempt: true, recipient: recipient.count === 1 };
      });

      if (recorded.attempt) attempts += 1;
      if (recorded.recipient) recipients += 1;
    }

    return { attempts, recipients };
  }

  async beginSendAttempt(
    input: BeginSendAttemptInput,
  ): Promise<AttemptRecord | null> {
    return this.prisma.$transaction(async (transaction) => {
      const fenced = await transaction.researchRecipient.updateMany({
        where: { id: input.recipientId, status: 'ELIGIBLE' },
        data: {
          status: 'SENDING',
          lastAttemptAt: input.attemptedAt,
          attemptCount: { increment: 1 },
        },
      });

      if (fenced.count !== 1) return null;

      const row = await transaction.researchFirstContactSend.create({
        data: {
          executionId: input.executionId,
          recipientId: input.recipientId,
          emailAccountId: input.emailAccountId,
          recipientAddress: input.recipientAddress,
          recipientDomain: input.recipientDomain,
          rfcMessageId: input.rfcMessageId,
          outcome: 'SENDING',
          attemptedAt: input.attemptedAt,
        },
      });

      return toAttempt(row);
    });
  }

  async finishSendAttempt(input: FinishSendAttemptInput): Promise<boolean> {
    return this.prisma.$transaction(async (transaction) => {
      const attempt = await transaction.researchFirstContactSend.updateMany({
        where: { id: input.attemptId, outcome: 'SENDING' },
        data: {
          outcome: input.outcome,
          failureCode: input.failureCode,
          failureMessage: input.failureMessage,
          completedAt: input.completedAt,
        },
      });

      if (attempt.count !== 1) return false;

      await transaction.researchRecipient.updateMany({
        where: { id: input.recipientId, status: 'SENDING' },
        data: {
          status:
            input.outcome === 'SENT'
              ? 'SENT'
              : input.outcome === 'FAILED'
                ? 'FAILED'
                : 'UNCERTAIN',
          lastAttemptAt: input.completedAt,
        },
      });

      if (input.outcome === 'SENT' && input.outbound !== undefined) {
        await transaction.communicationMessage.create({
          data: outboundMessageData(input.outbound),
        });
      }

      await transaction.researchFirstContactExecution.updateMany({
        where: {
          id: input.executionId,
          leaseToken: input.executionLeaseToken,
        },
        data: {
          nextSendAt: input.nextSendAt,
          lastProgressAt: input.lastProgressAt,
          failureCode: null,
        },
      });

      return true;
    });
  }

  async findBlockingAttempt(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
    readonly excludeRecipientId: string;
  }): Promise<AttemptRecord | null> {
    const row = await this.prisma.researchFirstContactSend.findFirst({
      where: {
        outcome: { in: ['SENDING', 'UNCERTAIN'] },
        recipientId: { not: input.excludeRecipientId },
        OR: [
          { recipientAddress: { in: [...input.addresses] } },
          { recipientDomain: input.domain },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });

    return row === null ? null : toAttempt(row);
  }

  async updateExecutionProgress(input: UpdateProgressInput): Promise<void> {
    const data: Prisma.ResearchFirstContactExecutionUpdateManyMutationInput = {
      lastProgressAt: input.lastProgressAt,
    };

    if (input.nextSendAt !== undefined) data.nextSendAt = input.nextSendAt;
    if (input.historyRefreshedAt !== undefined) {
      data.historyRefreshedAt = input.historyRefreshedAt;
    }
    if (input.failureCode !== undefined) data.failureCode = input.failureCode;

    await this.prisma.researchFirstContactExecution.updateMany({
      where: {
        id: input.executionId,
        leaseToken: input.executionLeaseToken,
      },
      data,
    });
  }

  async findSuppression(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
  }): Promise<SuppressionRecord | null> {
    if (input.addresses.length === 0 && input.domain === '') return null;

    const row = await this.prisma.communicationSuppression.findFirst({
      where: {
        OR: [
          { scope: 'EMAIL', value: { in: [...input.addresses] } },
          { scope: 'DOMAIN', value: input.domain },
        ],
      },
      orderBy: { createdAt: 'asc' },
    });

    return row === null ? null : toSuppression(row);
  }

  async listSuppressions(): Promise<SuppressionRecord[]> {
    const rows = await this.prisma.communicationSuppression.findMany({
      orderBy: { createdAt: 'desc' },
    });

    return rows.map(toSuppression);
  }

  async createSuppression(
    input: CreateSuppressionInput,
  ): Promise<SuppressionRecord> {
    const existing = await this.prisma.communicationSuppression.findUnique({
      where: {
        scope_value: { scope: input.scope, value: input.value },
      },
    });

    if (existing !== null) return toSuppression(existing);

    try {
      const row = await this.prisma.communicationSuppression.create({
        data: {
          scope: input.scope,
          value: input.value,
          reason: input.reason,
          note: input.note,
          sourceMessageId: input.sourceMessageId,
        },
      });

      return toSuppression(row);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;

      const row = await this.prisma.communicationSuppression.findUnique({
        where: {
          scope_value: { scope: input.scope, value: input.value },
        },
      });

      if (row === null) throw error;

      return toSuppression(row);
    }
  }

  async deleteSuppression(id: string): Promise<boolean> {
    const deleted = await this.prisma.communicationSuppression.deleteMany({
      where: { id },
    });

    return deleted.count === 1;
  }

  async loadAttachmentContents(
    researchId: string,
  ): Promise<AttachmentContent[]> {
    return this.prisma.researchAttachment.findMany({
      where: { researchId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        filename: true,
        mimeType: true,
        sizeBytes: true,
        sha256: true,
        content: true,
      },
    });
  }

  async acquireGlobalSendLock(
    ownerToken: string,
    now: Date,
    expiresAt: Date,
  ): Promise<boolean> {
    const existing = await this.prisma.firstContactSendLock.findUnique({
      where: { id: 'global' },
    });

    if (existing === null) {
      try {
        await this.prisma.firstContactSendLock.create({
          data: { id: 'global', ownerToken, acquiredAt: now, expiresAt },
        });

        return true;
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }

    const updated = await this.prisma.firstContactSendLock.updateMany({
      where: {
        id: 'global',
        OR: [
          { ownerToken: null },
          { expiresAt: null },
          { expiresAt: { lt: now } },
          { ownerToken },
        ],
      },
      data: { ownerToken, acquiredAt: now, expiresAt },
    });

    return updated.count === 1;
  }

  async releaseGlobalSendLock(ownerToken: string): Promise<void> {
    await this.prisma.firstContactSendLock.updateMany({
      where: { id: 'global', ownerToken },
      data: { ownerToken: null, acquiredAt: null, expiresAt: null },
    });
  }
}
