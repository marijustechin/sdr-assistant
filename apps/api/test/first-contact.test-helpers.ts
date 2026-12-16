import { ConflictException, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';

import type { CommunicationHistoryContract } from '../src/modules/communication-history/communication-history.types.js';
import { OutreachMessageBuilder } from '../src/modules/outreach-email/outreach-message.builder.js';
import type { ComposedOutreachEmail } from '../src/modules/outreach-email/outreach-email.types.js';
import {
  FIRST_CONTACT_POLICY_VERSION,
  defaultFirstContactOptions,
  type FirstContactOptions,
} from '../src/modules/first-contact/first-contact.options.js';
import type {
  FirstContactBodyCipher,
  FirstContactDeliveryPort,
  FirstContactHistoryPort,
  FirstContactMailboxPort,
  FirstContactMessageIds,
  FirstContactPolicyGate,
  FirstContactSemanticPort,
} from '../src/modules/first-contact/first-contact.ports.js';
import type {
  BeginSendAttemptInput,
  CreateExecutionInput,
  CreateSuppressionInput,
  ExecutionPatch,
  FinishSendAttemptInput,
  FirstContactStore,
  RecipientPatch,
  UpdateProgressInput,
} from '../src/modules/first-contact/first-contact.store.js';
import { FirstContactService } from '../src/modules/first-contact/first-contact.service.js';
import {
  contactDiscoveryActivationBlockers,
  contactDiscoveryActivationMessage,
} from '../src/modules/first-contact/first-contact.contact-discovery.js';
import type {
  AttemptRecord,
  AttachmentContent,
  AttachmentSnapshot,
  CoverageSnapshot,
  DeliveryResult,
  EmailAccountSnapshot,
  ExecutionRecord,
  FirstContactDecision,
  FirstContactStartMode,
  FirstContactStatus,
  LaunchContext,
  MailboxCoverage,
  OutboundMessageInput,
  PolicyDecision,
  ProfileAssociation,
  QualificationDecision,
  RecipientCounts,
  RecipientEvidence,
  RecipientPolicyEvidence,
  RecipientProfileEvidence,
  RecipientRecord,
  RecipientSelectionReason,
  RecipientSkipReason,
  RecipientStatus,
  ResearchCommunicationSettingsSnapshot,
  ResearchStatusValue,
  SemanticAssessmentView,
  SuppressionRecord,
  SuppressionScope,
  FirstContactStateView,
} from '../src/modules/first-contact/first-contact.types.js';

export const TEST_NOW = '2026-11-29T08:00:00.000Z';

export const EMPTY_EVIDENCE_SIGNATURE = createHash('sha256')
  .update(JSON.stringify([]))
  .digest('hex');

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

type ResearchRow = {
  id: string;
  status: ResearchStatusValue;
  country: string;
  publishedRunId: string | null;
  latestContactDiscoveryRunId: string | null;
  publishedContactDiscoveryTechnicalFailureCount: number;
  productId: string;
};

type SettingsRow = {
  emailAccountId: string | null;
  subject: string | null;
  body: string | null;
  queueSourceRunId: string | null;
};

export class FakeClock {
  constructor(private current: Date) {}

  now = (): Date => new Date(this.current.getTime());

  get date(): Date {
    return new Date(this.current.getTime());
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }

  set(iso: string): void {
    this.current = new Date(iso);
  }
}

let sequence = 0;

function nextId(prefix: string): string {
  sequence += 1;
  return `${prefix}-${sequence}`;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * In-memory persistence with the same observable semantics as the Prisma
 * adapter: conditional status transitions, an atomic recipient fence plus
 * attempt insert, an atomic outcome/outbound write and a global send lock.
 */
export class InMemoryFirstContactStore implements FirstContactStore {
  private readonly researches = new Map<string, ResearchRow>();
  private readonly settings = new Map<string, SettingsRow>();
  private readonly accounts = new Map<string, EmailAccountSnapshot>();
  private readonly attachments = new Map<string, AttachmentContent[]>();
  private readonly recipients = new Map<string, Mutable<RecipientRecord>>();
  private readonly executions = new Map<string, Mutable<ExecutionRecord>>();
  private readonly attempts: Mutable<AttemptRecord>[] = [];
  private readonly suppressions: Mutable<SuppressionRecord>[] = [];
  private readonly outbound: OutboundMessageInput[] = [];
  private lock: { ownerToken: string; expiresAt: Date } | null = null;
  private readonly activeContactDiscovery = new Set<string>();

  failNextFinish = false;

  readonly calls = {
    createExecution: 0,
    resetExecution: 0,
    suppressionCreated: 0,
    outboundWritten: 0,
    finishFailures: 0,
  };

  constructor(private readonly clock: FakeClock) {}

  seedResearch(
    id: string,
    status: ResearchStatusValue,
    publishedRunId: string | null = null,
    country = 'Lithuania',
    productId = 'test-product',
  ): void {
    this.researches.set(id, {
      id,
      status,
      country,
      publishedRunId,
      latestContactDiscoveryRunId: publishedRunId,
      publishedContactDiscoveryTechnicalFailureCount: 0,
      productId,
    });
  }

  seedContactDiscoveryActive(researchId: string): void {
    this.activeContactDiscovery.add(researchId);
  }

  seedContactDiscoveryRuns(
    researchId: string,
    state: {
      readonly latestRunId: string | null;
      readonly publishedRunId?: string | null;
      readonly publishedTechnicalFailureCount?: number;
    },
  ): void {
    const research = this.researches.get(researchId);
    if (research === undefined) {
      throw new Error(`Research ${researchId} is not seeded.`);
    }

    research.latestContactDiscoveryRunId = state.latestRunId;
    if (state.publishedRunId !== undefined) {
      research.publishedRunId = state.publishedRunId;
    }
    if (state.publishedTechnicalFailureCount !== undefined) {
      research.publishedContactDiscoveryTechnicalFailureCount =
        state.publishedTechnicalFailureCount;
    }
  }

  seedRecoveredContactDiscoveryPublication(
    researchId: string,
    runId: string,
  ): void {
    this.seedContactDiscoveryRuns(researchId, {
      latestRunId: runId,
      publishedRunId: runId,
      publishedTechnicalFailureCount: 0,
    });
    const settings = this.settings.get(researchId);
    if (settings !== undefined) {
      settings.queueSourceRunId = runId;
    }
    for (const recipient of this.recipients.values()) {
      if (recipient.researchId === researchId) {
        recipient.sourceRunId = runId;
      }
    }
  }

  seedSettings(researchId: string, settings: Partial<SettingsRow>): void {
    this.settings.set(researchId, {
      emailAccountId: null,
      subject: null,
      body: null,
      queueSourceRunId: null,
      ...settings,
    });
  }

  seedAccount(account: EmailAccountSnapshot): void {
    this.accounts.set(account.id, clone(account));
  }

  seedAccountPatch(
    accountId: string,
    patch: Partial<EmailAccountSnapshot>,
  ): void {
    const account = this.accounts.get(accountId);
    if (account === undefined) throw new Error('Unknown seeded account');
    Object.assign(account, patch);
  }

  seedAttachments(
    researchId: string,
    attachments: AttachmentContent[],
  ): void {
    this.attachments.set(researchId, attachments.map(clone));
  }

  seedRecipient(input: {
    researchId?: string;
    sourceRunId?: string;
    sourceCompanyIndex?: number;
    domain: string;
    companyName?: string | null;
    primaryEmail: string;
    queuePrimaryEmail?: string;
    alternativeEmails?: readonly string[];
    selectionReason?: RecipientSelectionReason;
    legalName?: string | null;
    country?: string | null;
    qualificationDecision?: QualificationDecision | null;
    profileAssociation?: ProfileAssociation;
    profile?: RecipientProfileEvidence | null;
    status?: RecipientStatus;
    decision?: FirstContactDecision | null;
    skipReason?: RecipientSkipReason | null;
    evidenceSignature?: string | null;
    evidenceMessageIds?: readonly string[];
  }): Mutable<RecipientRecord> {
    const row: Mutable<RecipientRecord> = {
      id: nextId('recipient'),
      researchId: input.researchId ?? 'research-1',
      sourceRunId: input.sourceRunId ?? 'run-1',
      sourceCompanyIndex: input.sourceCompanyIndex ?? this.recipients.size,
      domain: input.domain,
      companyName: input.companyName ?? null,
      primaryEmail: input.primaryEmail,
      queuePrimaryEmail: input.queuePrimaryEmail ?? input.primaryEmail,
      alternativeEmails: [...(input.alternativeEmails ?? [])],
      selectionReason: input.selectionReason ?? 'SALES_DEPARTMENT',
      legalName: input.legalName ?? 'UAB Synthetic',
      country: input.country ?? 'Lithuania',
      qualificationDecision: input.qualificationDecision ?? 'ACCEPTED',
      profileAssociation: input.profileAssociation ?? 'MISSING',
      profile: input.profile ?? null,
      status: input.status ?? 'PREPARED',
      decision: input.decision ?? null,
      skipReason: input.skipReason ?? null,
      evidenceSignature: input.evidenceSignature ?? null,
      evidenceMessageIds: [...(input.evidenceMessageIds ?? [])],
      lastAttemptAt: null,
      attemptCount: 0,
    };

    this.recipients.set(row.id, row);
    return row;
  }

  seedExecution(
    researchId: string,
    input: Partial<Mutable<ExecutionRecord>> = {},
  ): Mutable<ExecutionRecord> {
    const now = this.clock.date;
    const row: Mutable<ExecutionRecord> = {
      id: nextId('execution'),
      researchId,
      emailAccountId: 'account-1',
      status: 'RUNNING',
      startMode: 'NOW',
      scheduledAt: now,
      intervalMinutes: 5,
      policyVersion: FIRST_CONTACT_POLICY_VERSION,
      queueSourceRunId: 'run-1',
      coverageSnapshot: null,
      coverageAcknowledgedAt: now,
      inputFingerprint: null,
      preflightCompletedAt: now,
      historyRefreshedAt: now,
      startedAt: now,
      lastProgressAt: now,
      nextSendAt: now,
      stoppedAt: null,
      completedAt: null,
      failureCode: null,
      leaseToken: null,
      leaseUntil: null,
      createdAt: now,
      updatedAt: now,
      ...input,
    };

    this.executions.set(researchId, row);
    return row;
  }

  seedAttempt(input: {
    executionId?: string;
    recipientId?: string;
    emailAccountId?: string;
    recipientAddress: string;
    recipientDomain: string;
    rfcMessageId?: string;
    outcome?: AttemptRecord['outcome'];
    attemptedAt?: Date;
  }): Mutable<AttemptRecord> {
    const now = this.clock.date;
    const row: Mutable<AttemptRecord> = {
      id: nextId('attempt'),
      executionId: input.executionId ?? 'execution-other',
      recipientId: input.recipientId ?? 'recipient-other',
      emailAccountId: input.emailAccountId ?? 'account-1',
      recipientAddress: input.recipientAddress,
      recipientDomain: input.recipientDomain,
      rfcMessageId: input.rfcMessageId ?? 'seeded@example.test',
      outcome: input.outcome ?? 'UNCERTAIN',
      failureCode: null,
      failureMessage: null,
      attemptedAt: input.attemptedAt ?? now,
      completedAt: null,
      createdAt: now,
    };

    this.attempts.push(row);
    return row;
  }

  seedSuppression(input: {
    scope: SuppressionScope;
    value: string;
    reason?: SuppressionRecord['reason'];
  }): Mutable<SuppressionRecord> {
    const row: Mutable<SuppressionRecord> = {
      id: nextId('suppression'),
      scope: input.scope,
      value: input.value,
      reason: input.reason ?? 'MANUAL',
      note: null,
      sourceMessageId: null,
      createdAt: this.clock.date,
    };

    this.suppressions.push(row);
    return row;
  }

  seedLock(ownerToken: string, expiresAt: Date): void {
    this.lock = { ownerToken, expiresAt };
  }

  executionFor(researchId: string): ExecutionRecord | null {
    const row = this.executions.get(researchId);
    return row === undefined ? null : clone(row);
  }

  recipientById(id: string): RecipientRecord | null {
    const row = this.recipients.get(id);
    return row === undefined ? null : clone(row);
  }

  recipientsFor(researchId: string): RecipientRecord[] {
    return [...this.recipients.values()]
      .filter((row) => row.researchId === researchId)
      .sort((left, right) => left.sourceCompanyIndex - right.sourceCompanyIndex)
      .map(clone);
  }

  attemptsFor(): AttemptRecord[] {
    return this.attempts.map(clone);
  }

  suppressionsFor(): SuppressionRecord[] {
    return this.suppressions.map(clone);
  }

  outboundMessages(): OutboundMessageInput[] {
    return this.outbound.map(clone);
  }

  lockState(): { ownerToken: string; expiresAt: Date } | null {
    return this.lock === null ? null : { ...this.lock };
  }

  async loadLaunchContext(researchId: string): Promise<LaunchContext> {
    const research = this.researches.get(researchId);

    if (research === undefined) {
      throw new NotFoundException(`Research ${researchId} not found`);
    }

    const settings = this.settings.get(researchId) ?? null;
    const account =
      settings?.emailAccountId === null || settings?.emailAccountId === undefined
        ? null
        : (this.accounts.get(settings.emailAccountId) ?? null);
    const recipients = [...this.recipients.values()].filter(
      (row) => row.researchId === researchId,
    );
    const queueSourceRunId = settings?.queueSourceRunId ?? null;

    const queueRecipients =
      queueSourceRunId === null
        ? []
        : recipients.filter((row) => row.sourceRunId === queueSourceRunId);
    const queueValidated =
      queueSourceRunId !== null &&
      research.publishedRunId === queueSourceRunId &&
      queueRecipients.length > 0;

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
              subject: settings.subject,
              body: settings.body,
              queueSourceRunId: settings.queueSourceRunId,
            },
      account: account === null ? null : clone(account),
      attachments: (this.attachments.get(researchId) ?? []).map(
        ({ content: _content, ...metadata }) => metadata,
      ),
      recipientCount: recipients.length,
      queueRecipientCount: queueRecipients.length,
      latestPublishedRunId: research.publishedRunId,
      latestPublishedRunVersion:
        research.publishedRunId === null ? null : 'contact-discovery-v3.1',
      latestContactDiscoveryRunId: research.latestContactDiscoveryRunId,
      publishedContactDiscoveryTechnicalFailureCount:
        research.publishedContactDiscoveryTechnicalFailureCount,
      queueSourceRunVersion:
        queueSourceRunId === null ? null : 'contact-discovery-v3.1',
      contactDiscoveryActiveRunId: this.activeContactDiscovery.has(researchId)
        ? 'contact-discovery-run'
        : null,
      queueValidation: {
        validated: queueValidated,
        reason: queueValidated
          ? null
          : queueSourceRunId === null
            ? 'QUEUE_NOT_PREPARED'
            : research.publishedRunId !== queueSourceRunId
              ? 'QUEUE_STALE'
              : 'QUEUE_EMPTY',
      },
      execution: this.executionFor(researchId),
    };
  }

  async findExecution(researchId: string): Promise<ExecutionRecord | null> {
    return this.executionFor(researchId);
  }

  async createExecution(input: CreateExecutionInput): Promise<ExecutionRecord> {
    if (this.executions.has(input.researchId)) {
      throw new ConflictException(
        'A first-contact execution already exists for this research.',
      );
    }
    this.assertActivationAllowed(input);

    this.calls.createExecution += 1;
    const now = this.clock.date;
    const row: Mutable<ExecutionRecord> = {
      id: nextId('execution'),
      researchId: input.researchId,
      emailAccountId: input.emailAccountId,
      status: 'SCHEDULED',
      startMode: input.startMode,
      scheduledAt: input.scheduledAt,
      intervalMinutes: input.intervalMinutes,
      policyVersion: input.policyVersion,
      queueSourceRunId: input.queueSourceRunId,
      coverageSnapshot: null,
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
      createdAt: now,
      updatedAt: now,
    };

    this.executions.set(input.researchId, row);
    return clone(row);
  }

  async resetExecution(
    executionId: string,
    input: CreateExecutionInput,
  ): Promise<ExecutionRecord | null> {
    const row = this.executionById(executionId);

    if (
      row === null ||
      row.status !== 'COMPLETED' &&
      row.status !== 'CANCELLED' &&
      row.status !== 'FAILED'
    ) {
      return null;
    }
    this.assertActivationAllowed(input);

    this.calls.resetExecution += 1;
    const now = this.clock.date;

    Object.assign(row, {
      startMode: input.startMode,
      scheduledAt: input.scheduledAt,
      intervalMinutes: input.intervalMinutes,
      policyVersion: input.policyVersion,
      queueSourceRunId: input.queueSourceRunId,
      status: 'SCHEDULED' as FirstContactStatus,
      coverageSnapshot: null,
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
      updatedAt: now,
    });

    return clone(row);
  }

  private assertActivationAllowed(input: CreateExecutionInput): void {
    if (this.activeContactDiscovery.has(input.researchId)) {
      throw new ConflictException(
        'Contact Discovery is running for this research; wait for it to complete before starting first contact.',
      );
    }

    const research = this.researches.get(input.researchId);
    if (
      research === undefined ||
      input.queueSourceRunId === null ||
      research.publishedRunId !== input.queueSourceRunId
    ) {
      throw new ConflictException(
        'The prepared recipient queue is not from the latest published Contact Discovery run.',
      );
    }

    const blockers = contactDiscoveryActivationBlockers({
      activeRunId: this.activeContactDiscovery.has(input.researchId)
        ? 'contact-discovery-run'
        : null,
      latestRunId: research.latestContactDiscoveryRunId,
      latestPublishedRunId: research.publishedRunId,
      publishedTechnicalFailureCount:
        research.publishedContactDiscoveryTechnicalFailureCount,
    });
    if (blockers.length > 0) {
      throw new ConflictException(contactDiscoveryActivationMessage(blockers[0]));
    }
  }

  async transitionExecution(
    executionId: string,
    from: readonly FirstContactStatus[],
    to: FirstContactStatus,
    patch: ExecutionPatch = {},
  ): Promise<boolean> {
    const row = this.executionById(executionId);

    if (row === null || !from.includes(row.status)) return false;

    Object.assign(row, patch, { status: to, updatedAt: this.clock.date });
    return true;
  }

  async acquireExecutionLease(
    executionId: string,
    token: string,
    now: Date,
    until: Date,
  ): Promise<boolean> {
    const row = this.executionById(executionId);

    if (row === null) return false;
    if (
      row.status !== 'SCHEDULED' &&
      row.status !== 'PREFLIGHT' &&
      row.status !== 'RUNNING'
    ) {
      return false;
    }
    if (
      row.leaseToken !== null &&
      row.leaseUntil !== null &&
      row.leaseUntil.getTime() >= now.getTime()
    ) {
      return false;
    }

    row.leaseToken = token;
    row.leaseUntil = until;
    return true;
  }

  async releaseExecutionLease(
    executionId: string,
    token: string,
  ): Promise<void> {
    const row = this.executionById(executionId);

    if (row !== null && row.leaseToken === token) {
      row.leaseToken = null;
      row.leaseUntil = null;
    }
  }

  async listRunnableExecutions(
    now: Date,
    limit: number,
  ): Promise<ExecutionRecord[]> {
    return [...this.executions.values()]
      .filter((row) => {
        if (
          row.leaseToken !== null &&
          row.leaseUntil !== null &&
          row.leaseUntil.getTime() >= now.getTime()
        ) {
          return false;
        }

        if (row.status === 'SCHEDULED') {
          return row.scheduledAt.getTime() <= now.getTime();
        }
        if (row.status === 'PREFLIGHT') return true;
        if (row.status === 'RUNNING') {
          return (
            row.nextSendAt === null ||
            row.nextSendAt.getTime() <= now.getTime()
          );
        }
        return false;
      })
      .sort(
        (left, right) =>
          (left.scheduledAt?.getTime() ?? 0) -
          (right.scheduledAt?.getTime() ?? 0),
      )
      .slice(0, limit)
      .map(clone);
  }

  async loadRecipients(researchId: string): Promise<RecipientRecord[]> {
    return this.recipientsFor(researchId);
  }

  async nextEligibleRecipient(
    researchId: string,
  ): Promise<RecipientRecord | null> {
    const row = [...this.recipients.values()]
      .filter(
        (candidate) =>
          candidate.researchId === researchId &&
          candidate.status === 'ELIGIBLE',
      )
      .sort(
        (left, right) => left.sourceCompanyIndex - right.sourceCompanyIndex,
      )[0];

    return row === undefined ? null : clone(row);
  }

  async applyRecipientDecision(
    recipientId: string,
    status: 'ELIGIBLE' | 'SKIPPED',
    patch: RecipientPatch,
  ): Promise<boolean> {
    const row = this.recipients.get(recipientId);

    if (
      row === undefined ||
      row.status === 'SENDING' ||
      row.status === 'SENT' ||
      row.status === 'UNCERTAIN'
    ) {
      return false;
    }

    Object.assign(row, patch, { status, updatedAt: this.clock.date });
    return true;
  }

  async transitionRecipient(
    recipientId: string,
    from: readonly RecipientStatus[],
    to: RecipientStatus,
    patch: RecipientPatch = {},
  ): Promise<boolean> {
    const row = this.recipients.get(recipientId);

    if (row === undefined || !from.includes(row.status)) return false;

    Object.assign(row, patch, { status: to, updatedAt: this.clock.date });
    return true;
  }

  async resetRecipientsForRestart(researchId: string): Promise<number> {
    let count = 0;

    for (const row of this.recipients.values()) {
      if (row.researchId !== researchId) continue;
      if (
        row.status === 'SENDING' ||
        row.status === 'SENT' ||
        row.status === 'UNCERTAIN'
      ) {
        continue;
      }

      Object.assign(row, {
        status: 'PREPARED' as RecipientStatus,
        decision: null,
        skipReason: null,
        evidenceSignature: null,
        evidenceMessageIds: [],
        updatedAt: this.clock.date,
      });
      count += 1;
    }

    return count;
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

    for (const row of this.recipients.values()) {
      if (row.researchId === researchId) counts[row.status] += 1;
    }

    return counts;
  }

  async recoverStaleSends(input: {
    readonly now: Date;
    readonly maxAgeMs: number;
    readonly executionId?: string;
  }): Promise<{ readonly attempts: number; readonly recipients: number }> {
    const cutoff = input.now.getTime() - input.maxAgeMs;
    let attempts = 0;
    let recipients = 0;

    for (const attempt of this.attempts) {
      if (attempt.outcome !== 'SENDING') continue;
      if (
        input.executionId !== undefined &&
        attempt.executionId !== input.executionId
      ) {
        continue;
      }
      if (attempt.attemptedAt.getTime() >= cutoff) continue;

      attempt.outcome = 'UNCERTAIN';
      attempt.failureCode = 'SEND_INTERRUPTED';
      attempt.failureMessage =
        'The send was interrupted; delivery is unknown and it will not be retried automatically.';
      attempt.completedAt = input.now;
      attempts += 1;

      const recipient = this.recipients.get(attempt.recipientId);
      if (recipient !== undefined && recipient.status === 'SENDING') {
        recipient.status = 'UNCERTAIN';
        recipient.lastAttemptAt = input.now;
        recipients += 1;
      }

      const execution = [...this.executions.values()].find(
        (row) => row.id === attempt.executionId,
      );
      if (execution !== undefined && execution.status === 'RUNNING') {
        execution.nextSendAt = new Date(
          input.now.getTime() + execution.intervalMinutes * 60_000,
        );
        execution.lastProgressAt = input.now;
      }
    }

    return { attempts, recipients };
  }

  async beginSendAttempt(
    input: BeginSendAttemptInput,
  ): Promise<AttemptRecord | null> {
    const recipient = this.recipients.get(input.recipientId);

    if (recipient === undefined || recipient.status !== 'ELIGIBLE') {
      return null;
    }

    recipient.status = 'SENDING';
    recipient.lastAttemptAt = input.attemptedAt;
    recipient.attemptCount += 1;

    const row: Mutable<AttemptRecord> = {
      id: nextId('attempt'),
      executionId: input.executionId,
      recipientId: input.recipientId,
      emailAccountId: input.emailAccountId,
      recipientAddress: input.recipientAddress,
      recipientDomain: input.recipientDomain,
      rfcMessageId: input.rfcMessageId,
      outcome: 'SENDING',
      failureCode: null,
      failureMessage: null,
      attemptedAt: input.attemptedAt,
      completedAt: null,
      createdAt: this.clock.date,
    };

    this.attempts.push(row);
    return clone(row);
  }

  async finishSendAttempt(input: FinishSendAttemptInput): Promise<boolean> {
    if (this.failNextFinish) {
      this.failNextFinish = false;
      this.calls.finishFailures += 1;
      throw new Error('simulated persistence failure');
    }

    const attempt = this.attempts.find(
      (row) => row.id === input.attemptId,
    );

    if (attempt === undefined || attempt.outcome !== 'SENDING') return false;

    attempt.outcome = input.outcome;
    attempt.failureCode = input.failureCode;
    attempt.failureMessage = input.failureMessage;
    attempt.completedAt = input.completedAt;

    const recipient = this.recipients.get(input.recipientId);
    if (recipient !== undefined && recipient.status === 'SENDING') {
      recipient.status =
        input.outcome === 'SENT'
          ? 'SENT'
          : input.outcome === 'FAILED'
            ? 'FAILED'
            : 'UNCERTAIN';
      recipient.lastAttemptAt = input.completedAt;
    }

    if (input.outcome === 'SENT' && input.outbound !== undefined) {
      this.calls.outboundWritten += 1;
      this.outbound.push(clone(input.outbound));
    }

    const execution = this.executionById(input.executionId);
    if (
      execution !== null &&
      execution.leaseToken === input.executionLeaseToken
    ) {
      execution.nextSendAt = input.nextSendAt;
      execution.lastProgressAt = input.lastProgressAt;
      execution.failureCode = null;
    }

    return true;
  }

  async findBlockingAttempt(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
    readonly excludeRecipientId: string;
  }): Promise<AttemptRecord | null> {
    const row = this.attempts.find(
      (candidate) =>
        (candidate.outcome === 'SENDING' ||
          candidate.outcome === 'UNCERTAIN') &&
        candidate.recipientId !== input.excludeRecipientId &&
        (input.addresses.includes(candidate.recipientAddress) ||
          candidate.recipientDomain === input.domain),
    );

    return row === undefined ? null : clone(row);
  }

  async updateExecutionProgress(input: UpdateProgressInput): Promise<void> {
    const row = this.executionById(input.executionId);

    if (row === null || row.leaseToken !== input.executionLeaseToken) return;

    if (input.nextSendAt !== undefined) row.nextSendAt = input.nextSendAt;
    if (input.historyRefreshedAt !== undefined) {
      row.historyRefreshedAt = input.historyRefreshedAt;
    }
    if (input.failureCode !== undefined) row.failureCode = input.failureCode;
    row.lastProgressAt = input.lastProgressAt;
  }

  async findSuppression(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
  }): Promise<SuppressionRecord | null> {
    const row = this.suppressions.find(
      (candidate) =>
        (candidate.scope === 'EMAIL' &&
          input.addresses.includes(candidate.value)) ||
        (candidate.scope === 'DOMAIN' && candidate.value === input.domain),
    );

    return row === undefined ? null : clone(row);
  }

  async listSuppressions(): Promise<SuppressionRecord[]> {
    return this.suppressionsFor();
  }

  async createSuppression(
    input: CreateSuppressionInput,
  ): Promise<SuppressionRecord> {
    const existing = this.suppressions.find(
      (row) => row.scope === input.scope && row.value === input.value,
    );

    if (existing !== undefined) return clone(existing);

    this.calls.suppressionCreated += 1;
    const row: Mutable<SuppressionRecord> = {
      id: nextId('suppression'),
      scope: input.scope,
      value: input.value,
      reason: input.reason,
      note: input.note,
      sourceMessageId: input.sourceMessageId,
      createdAt: this.clock.date,
    };

    this.suppressions.push(row);
    return clone(row);
  }

  async deleteSuppression(id: string): Promise<boolean> {
    const index = this.suppressions.findIndex((row) => row.id === id);
    if (index === -1) return false;

    this.suppressions.splice(index, 1);
    return true;
  }

  async loadAttachmentContents(
    researchId: string,
  ): Promise<AttachmentContent[]> {
    return (this.attachments.get(researchId) ?? []).map(clone);
  }

  async acquireGlobalSendLock(
    ownerToken: string,
    now: Date,
    expiresAt: Date,
  ): Promise<boolean> {
    if (
      this.lock !== null &&
      this.lock.ownerToken !== ownerToken &&
      this.lock.expiresAt.getTime() >= now.getTime()
    ) {
      return false;
    }

    this.lock = { ownerToken, expiresAt };
    return true;
  }

  async releaseGlobalSendLock(ownerToken: string): Promise<void> {
    if (this.lock !== null && this.lock.ownerToken === ownerToken) {
      this.lock = null;
    }
  }

  private executionById(executionId: string): Mutable<ExecutionRecord> | null {
    for (const row of this.executions.values()) {
      if (row.id === executionId) return row;
    }

    return null;
  }
}

export class FakeMailbox implements FirstContactMailboxPort {
  coverage: MailboxCoverage;
  syncs = 0;
  accountSyncs = 0;
  throwOnSync = false;
  throwOnAccountSync = false;
  onAccountSync: (() => void) | null = null;

  constructor(coverage: MailboxCoverage) {
    this.coverage = coverage;
  }

  async syncMailboxes(): Promise<MailboxCoverage> {
    this.syncs += 1;
    if (this.throwOnSync) throw new Error('synthetic sync failure');
    return this.coverage;
  }

  async syncAccount(emailAccountId: string): Promise<MailboxCoverage> {
    this.accountSyncs += 1;
    this.onAccountSync?.();
    if (this.throwOnAccountSync) throw new Error('synthetic account sync failure');

    return {
      ...this.coverage,
      accounts: this.coverage.accounts.filter(
        (account) => account.emailAccountId === emailAccountId,
      ),
    };
  }

  async getCoverage(): Promise<MailboxCoverage> {
    return this.coverage;
  }
}

export class FakeHistory implements FirstContactHistoryPort {
  contract: CommunicationHistoryContract;
  readonly evidence = new Map<string, RecipientEvidence>();
  readonly orderedEvidence = new Map<string, RecipientEvidence[]>();
  readonly priorProducts = new Map<string, readonly string[]>();
  readonly senders = new Map<string, string>();
  readonly indexedThreads: Array<{ emailAccountId: string; threadKey: string }> =
    [];
  readonly semanticContracts: Array<CommunicationHistoryContract | undefined> =
    [];
  rebuilds = 0;
  contractLoads = 0;
  throwOnRebuild = false;
  throwOnContract = false;

  constructor(contract: CommunicationHistoryContract) {
    this.contract = contract;
  }

  async rebuildIndex(): Promise<void> {
    this.rebuilds += 1;
    if (this.throwOnRebuild) throw new Error('synthetic rebuild failure');
  }

  async getContract(researchId: string): Promise<CommunicationHistoryContract> {
    this.contractLoads += 1;
    if (this.throwOnContract) throw new Error('synthetic contract failure');
    return this.contract;
  }

  async getRecipientEvidence(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
    readonly since?: Date;
  }): Promise<RecipientEvidence> {
    const ordered = this.orderedEvidence.get(input.domain);
    if (ordered !== undefined && ordered.length > 0) {
      const next = ordered.shift();
      if (next !== undefined) return next;
    }

    return this.evidence.get(input.domain) ?? emptyEvidence();
  }

  async getPriorProducts(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
  }): Promise<readonly string[]> {
    return this.priorProducts.get(input.domain) ?? [];
  }

  async indexThread(
    emailAccountId: string,
    threadKey: string,
  ): Promise<void> {
    this.indexedThreads.push({ emailAccountId, threadKey });
  }

  async getMessageSenders(
    messageIds: readonly string[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();

    for (const id of messageIds) {
      const sender = this.senders.get(id);
      if (sender !== undefined) result.set(id, sender);
    }

    return result;
  }
}

export class FakeSemantic implements FirstContactSemanticPort {
  readonly decisions = new Map<string, SemanticAssessmentView>();
  readonly calls: Array<{
    companyDomain: string;
    hasContract: boolean;
  }> = [];

  async assess(input: {
    readonly researchId: string;
    readonly companyDomain: string;
    readonly contract?: CommunicationHistoryContract;
  }): Promise<SemanticAssessmentView> {
    this.calls.push({
      companyDomain: input.companyDomain,
      hasContract: input.contract !== undefined,
    });

    return (
      this.decisions.get(input.companyDomain) ?? {
        decision: 'NO_EVIDENCE',
        optOut: false,
        optOutCheckComplete: true,
        optOutMessageIds: [],
        evidenceMessageIds: [],
        historyComplete: true,
        invalidCode: null,
      }
    );
  }
}

export class FakeDelivery implements FirstContactDeliveryPort {
  readonly sent: Array<{
    account: EmailAccountSnapshot;
    message: ComposedOutreachEmail;
  }> = [];
  readonly results: DeliveryResult[] = [];
  defaultResult: DeliveryResult = {
    outcome: 'SENT',
    failureCode: null,
    failureMessage: null,
  };

  async send(input: {
    readonly researchId: string;
    readonly account: EmailAccountSnapshot;
    readonly message: ComposedOutreachEmail;
  }): Promise<DeliveryResult> {
    this.sent.push({ account: clone(input.account), message: input.message });
    return this.results.shift() ?? this.defaultResult;
  }
}

export class FakePolicy implements FirstContactPolicyGate {
  configured = true;
  launch: PolicyDecision = { allowed: true };
  send: PolicyDecision = { allowed: true };
  footer: string | null = null;
  footerFor: string | null = null;
  readonly footerInputs: Array<{
    researchId: string;
    targetCountry: string;
  }> = [];
  readonly launchInputs: Array<{
    researchId: string;
    targetCountry: string;
    coverageAcknowledged: boolean;
  }> = [];
  readonly sendInputs: Array<{
    researchId: string;
    targetCountry: string;
    recipient: RecipientPolicyEvidence;
  }> = [];

  isConfigured(): boolean {
    return this.configured;
  }

  version(): string {
    return FIRST_CONTACT_POLICY_VERSION;
  }

  messageFooter(): string | null {
    return this.footer;
  }

  messageFooterFor(input: {
    researchId: string;
    targetCountry: string;
  }): string | null {
    this.footerInputs.push(input);
    return this.footerFor ?? this.footer;
  }

  assertLaunchAllowed(input: {
    researchId: string;
    targetCountry: string;
    coverageAcknowledged: boolean;
  }): PolicyDecision {
    this.launchInputs.push(input);
    return this.launch;
  }

  assertSendAllowed(input: {
    researchId: string;
    targetCountry: string;
    recipient: RecipientPolicyEvidence;
  }): PolicyDecision {
    this.sendInputs.push(input);
    return this.send;
  }
}

export class FakeMessageIds implements FirstContactMessageIds {
  private counter = 0;
  readonly generated: string[] = [];

  create(senderAddress: string): string {
    this.counter += 1;
    const id = `synthetic-${this.counter}@${senderAddress.split('@')[1] ?? 'example.test'}`;
    this.generated.push(id);
    return id;
  }
}

export class FakeCipher implements FirstContactBodyCipher {
  encrypt(text: string): Uint8Array {
    return new TextEncoder().encode(`cipher:${text}`);
  }
}

export function syntheticAccount(
  overrides: Partial<EmailAccountSnapshot> = {},
): EmailAccountSnapshot {
  return {
    id: 'account-1',
    name: 'Synthetic mailbox',
    emailAddress: 'sales@example.test',
    senderName: 'Synthetic Sender',
    enabled: true,
    smtpHost: 'smtp.example.test',
    smtpPort: 587,
    smtpSecurity: 'STARTTLS',
    smtpUsername: 'sales@example.test',
    smtpPasswordEncrypted: 'v1.synthetic-ciphertext',
    smtpVerificationStatus: 'VERIFIED',
    signatureName: 'Best regards',
    signatureCompany: 'Synthetic Co',
    signaturePhone: null,
    signatureWebsite: null,
    signatureWhatsapp: null,
    signatureText: null,
    ...overrides,
  };
}

export function completeCoverage(
  account: EmailAccountSnapshot,
  overrides: Partial<MailboxCoverage['accounts'][number]> = {},
): MailboxCoverage {
  return {
    complete: true,
    failureCode: null,
    accounts: [
      {
        emailAccountId: account.id,
        emailAddress: account.emailAddress,
        enabled: true,
        status: 'IDLE',
        sentFolderFound: true,
        sentInitialSyncCompleted: true,
        lastSuccessAt: TEST_NOW,
        failureCode: null,
        ...overrides,
      },
    ],
  };
}

export function incompleteCoverage(
  account: EmailAccountSnapshot,
  failureCode = 'SENT_FOLDER_MISSING',
): MailboxCoverage {
  return {
    complete: false,
    failureCode,
    accounts: [
      {
        emailAccountId: account.id,
        emailAddress: account.emailAddress,
        enabled: true,
        status: 'IDLE',
        sentFolderFound: false,
        sentInitialSyncCompleted: false,
        lastSuccessAt: TEST_NOW,
        failureCode,
      },
    ],
  };
}

export function emptyEvidence(): RecipientEvidence {
  return {
    signature: EMPTY_EVIDENCE_SIGNATURE,
    messageIds: [],
    inboundCount: 0,
    outboundCount: 0,
    inboundBodyIncomplete: false,
  };
}

export function evidence(input: {
  signature: string;
  messageIds?: readonly string[];
  inboundCount?: number;
  outboundCount?: number;
  inboundBodyIncomplete?: boolean;
}): RecipientEvidence {
  return {
    signature: input.signature,
    messageIds: [...(input.messageIds ?? [])],
    inboundCount: input.inboundCount ?? 0,
    outboundCount: input.outboundCount ?? 0,
    inboundBodyIncomplete: input.inboundBodyIncomplete ?? false,
  };
}

type CompanySeed = {
  readonly domain: string;
  readonly companyName?: string | null;
  readonly outboundMessageIds?: readonly string[];
  readonly inboundMessageIds?: readonly string[];
};

function link(
  messageId: string,
  direction: 'INBOUND' | 'OUTBOUND',
): CommunicationHistoryContract['companies'][number]['previousOutbound']['messages'][number] {
  return {
    messageId,
    threadKey: messageId,
    direction,
    evidence:
      direction === 'OUTBOUND'
        ? 'OUTBOUND_EXACT_PRIMARY'
        : 'INBOUND_EXACT_PRIMARY',
    via: 'DIRECT',
    affiliationInferred: false,
    threadAmbiguous: false,
  };
}

export function historyContract(
  companies: readonly CompanySeed[],
  overrides: Partial<CommunicationHistoryContract> = {},
): CommunicationHistoryContract {
  const mapped = companies.map((seed) => {
    const outboundIds = seed.outboundMessageIds ?? [];
    const inboundIds = seed.inboundMessageIds ?? [];

    return {
      company: {
        id: `company-${seed.domain}`,
        domain: seed.domain,
        name: seed.companyName ?? seed.domain,
      },
      previousOutbound: {
        identified: outboundIds.length > 0,
        messages: outboundIds.map((id) => link(id, 'OUTBOUND')),
        threads: [],
      },
      associatedInbound: {
        identified: inboundIds.length > 0,
        messages: inboundIds.map((id) => link(id, 'INBOUND')),
        threads: [],
        classification: 'ASSOCIATED_RAW_INBOUND' as const,
        affiliationInferred: false as const,
      },
      ambiguous: false,
      noIdentifiedContact:
        outboundIds.length === 0 && inboundIds.length === 0,
    };
  });

  const outboundCount = mapped.filter(
    (company) => company.previousOutbound.identified,
  ).length;
  const inboundCount = mapped.filter(
    (company) => company.associatedInbound.identified,
  ).length;

  return {
    researchId: 'research-1',
    coverage: {
      messageCount: outboundCount + inboundCount,
      threadCount: outboundCount + inboundCount,
      accountCount: 1,
      outboundCount,
      inboundCount,
      firstMessageAt: null,
      lastMessageAt: null,
      rawInboundCount: inboundCount,
      associatedRawInboundCount: inboundCount,
      unresolvedRawInboundCount: 0,
      ambiguousInboundCount: 0,
      commercialResponseClassification: 'NOT_CLASSIFIED',
      commercialResponseCount: null,
      limitations: [],
      absenceIsNotProof: true,
    },
    companies: mapped,
    identifiedOutboundCompanyCount: outboundCount,
    associatedInboundCompanyCount: inboundCount,
    unambiguousAssociatedInboundCompanyCount: inboundCount,
    noIdentifiedContactCompanyCount:
      mapped.length - outboundCount - inboundCount,
    ambiguousAssociationCount: 0,
    ambiguousMessageCount: 0,
    ambiguousThreadCount: 0,
    ambiguousCompanyCount: 0,
    ambiguousAssociations: [],
    absenceIsNotProof: true,
    ...overrides,
  };
}

export function semanticDecision(
  decision: SemanticAssessmentView['decision'],
  overrides: Partial<SemanticAssessmentView> = {},
): SemanticAssessmentView {
  return {
    decision,
    optOut: false,
    optOutCheckComplete: true,
    optOutMessageIds: [],
    evidenceMessageIds: [],
    historyComplete: true,
    invalidCode: null,
    ...overrides,
  };
}

export type Harness = {
  readonly clock: FakeClock;
  readonly store: InMemoryFirstContactStore;
  readonly mailbox: FakeMailbox;
  readonly history: FakeHistory;
  readonly semantic: FakeSemantic;
  readonly delivery: FakeDelivery;
  readonly policy: FakePolicy;
  readonly messageIds: FakeMessageIds;
  readonly cipher: FakeCipher;
  readonly options: FirstContactOptions;
  readonly service: FirstContactService;
};

export function createHarness(nowIso: string = TEST_NOW): Harness {
  const clock = new FakeClock(new Date(nowIso));
  const store = new InMemoryFirstContactStore(clock);
  const mailbox = new FakeMailbox({
    complete: true,
    failureCode: null,
    accounts: [],
  });
  const history = new FakeHistory(historyContract([]));
  const semantic = new FakeSemantic();
  const delivery = new FakeDelivery();
  const policy = new FakePolicy();
  const messageIds = new FakeMessageIds();
  const cipher = new FakeCipher();
  const options: FirstContactOptions = {
    ...defaultFirstContactOptions(),
    now: clock.now,
    schedulerEnabled: false,
    tickMs: 1_000,
    preflightLeaseMs: 60_000,
    sendLeaseMs: 60_000,
    globalSendLeaseMs: 60_000,
    staleSendMs: 60_000,
    historyRecheckMs: 30 * 60_000,
    historyRefreshBackoffMs: 15 * 60_000,
    idleRetryMs: 1_000,
    maxRecipientsPerTick: 10,
    maxExecutionsPerTick: 5,
  };
  const service = new FirstContactService(
    store,
    mailbox,
    history,
    semantic,
    delivery,
    policy,
    messageIds,
    cipher,
    options,
    new OutreachMessageBuilder(),
  );

  return {
    clock,
    store,
    mailbox,
    history,
    semantic,
    delivery,
    policy,
    messageIds,
    cipher,
    options,
    service,
  };
}

export type SeedLaunchableOptions = {
  readonly now?: string;
  readonly runId?: string;
  readonly recipients?: readonly {
    readonly domain: string;
    readonly primaryEmail: string;
    readonly alternativeEmails?: readonly string[];
    readonly companyName?: string | null;
  }[];
  readonly account?: Partial<EmailAccountSnapshot>;
};

/**
 * Seeds one completed research with a published run, an enabled verified
 * account, a saved initial email and two prepared recipients.
 */
export function seedLaunchable(
  harness: Harness,
  options: SeedLaunchableOptions = {},
): {
  account: EmailAccountSnapshot;
  recipients: RecipientRecord[];
} {
  const account = syntheticAccount(options.account);
  const seeds =
    options.recipients ??
    [
      { domain: 'alpha.test', primaryEmail: 'sales@alpha.test' },
      { domain: 'beta.test', primaryEmail: 'info@beta.test' },
    ];
  const runId = options.runId ?? 'run-1';

  harness.store.seedResearch('research-1', 'COMPLETED', runId);
  harness.store.seedAccount(account);
  harness.store.seedSettings('research-1', {
    emailAccountId: account.id,
    subject: 'Synthetic subject',
    body: 'Synthetic body',
    queueSourceRunId: runId,
  });

  const recipients = seeds.map((seed, index) =>
    harness.store.seedRecipient({
      domain: seed.domain,
      companyName: seed.companyName ?? null,
      primaryEmail: seed.primaryEmail,
      alternativeEmails: seed.alternativeEmails ?? [],
      sourceRunId: runId,
      sourceCompanyIndex: index,
    }),
  );

  harness.mailbox.coverage = completeCoverage(account);
  harness.history.contract = historyContract(
    recipients.map((recipient) => ({ domain: recipient.domain })),
  );

  return { account, recipients };
}

export function startNow(harness: Harness): Promise<FirstContactStateView> {
  return harness.service.start({
    researchId: 'research-1',
    mode: 'NOW',
    scheduledAt: null,
    intervalMinutes: 5,
    acknowledgeCoverage: true,
  });
}

export async function runPreflight(harness: Harness): Promise<void> {
  await startNow(harness);
  await harness.service.tick();
}

export function fiveMinutes(): number {
  return 5 * 60_000;
}
