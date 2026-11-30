/**
 * Persistence port of the first-contact core.
 *
 * Every state transition that matters for duplicate protection is a conditional
 * database write: the recipient fence changes `ELIGIBLE` to `SENDING` only for
 * one caller, the attempt row is created in the same transaction, and the final
 * outcome is written together with the outbound message. The Prisma adapter and
 * the in-memory test stand-in implement the same semantics.
 */

import type {
  AttemptRecord,
  AttachmentContent,
  ExecutionRecord,
  FirstContactDecision,
  FirstContactStartMode,
  FirstContactStatus,
  LaunchContext,
  RecipientCounts,
  RecipientRecord,
  RecipientSkipReason,
  RecipientStatus,
  SuppressionReason,
  SuppressionRecord,
  SuppressionScope,
  OutboundMessageInput,
  SendOutcome,
} from './first-contact.types.js';

export type CreateExecutionInput = {
  readonly researchId: string;
  readonly emailAccountId: string;
  readonly startMode: FirstContactStartMode;
  readonly scheduledAt: Date;
  readonly intervalMinutes: number;
  readonly policyVersion: string;
  readonly queueSourceRunId: string | null;
  readonly coverageAcknowledgedAt: Date;
};

export type ExecutionPatch = {
  readonly startMode?: FirstContactStartMode;
  readonly scheduledAt?: Date;
  readonly intervalMinutes?: number;
  readonly queueSourceRunId?: string | null;
  readonly coverageSnapshot?: unknown;
  readonly coverageAcknowledgedAt?: Date | null;
  readonly inputFingerprint?: string | null;
  readonly preflightCompletedAt?: Date | null;
  readonly historyRefreshedAt?: Date | null;
  readonly startedAt?: Date | null;
  readonly lastProgressAt?: Date | null;
  readonly nextSendAt?: Date | null;
  readonly stoppedAt?: Date | null;
  readonly completedAt?: Date | null;
  readonly failureCode?: string | null;
  readonly leaseToken?: string | null;
  readonly leaseUntil?: Date | null;
};

export type RecipientPatch = {
  readonly decision?: FirstContactDecision | null;
  readonly skipReason?: RecipientSkipReason | null;
  readonly evidenceSignature?: string | null;
  readonly evidenceMessageIds?: readonly string[];
  readonly lastAttemptAt?: Date | null;
  readonly attemptCount?: number;
};

export type BeginSendAttemptInput = {
  readonly executionId: string;
  readonly recipientId: string;
  readonly emailAccountId: string;
  readonly recipientAddress: string;
  readonly recipientDomain: string;
  readonly rfcMessageId: string;
  readonly attemptedAt: Date;
};

export type FinishSendAttemptInput = {
  readonly attemptId: string;
  readonly recipientId: string;
  readonly executionId: string;
  readonly executionLeaseToken: string;
  readonly outcome: SendOutcome;
  readonly failureCode: string | null;
  readonly failureMessage: string | null;
  readonly completedAt: Date;
  readonly nextSendAt: Date;
  readonly lastProgressAt: Date;
  readonly outbound?: OutboundMessageInput;
};

export type UpdateProgressInput = {
  readonly executionId: string;
  readonly executionLeaseToken: string;
  readonly lastProgressAt: Date;
  readonly nextSendAt?: Date | null;
  readonly historyRefreshedAt?: Date;
  readonly failureCode?: string | null;
};

export type CreateSuppressionInput = {
  readonly scope: SuppressionScope;
  readonly value: string;
  readonly reason: SuppressionReason;
  readonly note: string | null;
  readonly sourceMessageId: string | null;
};

export interface FirstContactStore {
  loadLaunchContext(researchId: string): Promise<LaunchContext>;

  findExecution(researchId: string): Promise<ExecutionRecord | null>;

  createExecution(input: CreateExecutionInput): Promise<ExecutionRecord>;

  /** Re-arms a terminal execution for a new explicitly started run. */
  resetExecution(
    executionId: string,
    input: CreateExecutionInput,
  ): Promise<ExecutionRecord | null>;

  transitionExecution(
    executionId: string,
    from: readonly FirstContactStatus[],
    to: FirstContactStatus,
    patch?: ExecutionPatch,
  ): Promise<boolean>;

  acquireExecutionLease(
    executionId: string,
    token: string,
    now: Date,
    until: Date,
  ): Promise<boolean>;

  releaseExecutionLease(executionId: string, token: string): Promise<void>;

  /** Due scheduled/running executions and any interrupted preflight. */
  listRunnableExecutions(
    now: Date,
    limit: number,
  ): Promise<ExecutionRecord[]>;

  loadRecipients(researchId: string): Promise<RecipientRecord[]>;

  nextEligibleRecipient(researchId: string): Promise<RecipientRecord | null>;

  /** Writes an eligibility decision; terminal and in-flight rows are untouched. */
  applyRecipientDecision(
    recipientId: string,
    status: 'ELIGIBLE' | 'SKIPPED',
    patch: RecipientPatch,
  ): Promise<boolean>;

  transitionRecipient(
    recipientId: string,
    from: readonly RecipientStatus[],
    to: RecipientStatus,
    patch?: RecipientPatch,
  ): Promise<boolean>;

  /** Non-terminal, non-sending recipients return to `PREPARED`. */
  resetRecipientsForRestart(researchId: string): Promise<number>;

  countRecipients(researchId: string): Promise<RecipientCounts>;

  /**
   * Converts stale `SENDING` attempts (and their recipients) to `UNCERTAIN`.
   * A crash after SMTP acceptance is therefore never retried automatically.
   */
  recoverStaleSends(input: {
    readonly now: Date;
    readonly maxAgeMs: number;
    readonly executionId?: string;
  }): Promise<{ readonly attempts: number; readonly recipients: number }>;

  /**
   * Atomically fences the recipient (`ELIGIBLE` → `SENDING`) and creates the
   * durable attempt. Returns null when another caller won the fence.
   */
  beginSendAttempt(input: BeginSendAttemptInput): Promise<AttemptRecord | null>;

  /**
   * Atomically finalizes the attempt, the recipient status, the execution
   * pacing and (on acceptance) the local outbound message.
   */
  finishSendAttempt(input: FinishSendAttemptInput): Promise<boolean>;

  /** Unresolved (`SENDING`/`UNCERTAIN`) attempts for the same company. */
  findBlockingAttempt(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
    readonly excludeRecipientId: string;
  }): Promise<AttemptRecord | null>;

  updateExecutionProgress(input: UpdateProgressInput): Promise<void>;

  findSuppression(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
  }): Promise<SuppressionRecord | null>;

  listSuppressions(): Promise<SuppressionRecord[]>;

  createSuppression(
    input: CreateSuppressionInput,
  ): Promise<SuppressionRecord>;

  deleteSuppression(id: string): Promise<boolean>;

  loadAttachmentContents(researchId: string): Promise<AttachmentContent[]>;

  acquireGlobalSendLock(
    ownerToken: string,
    now: Date,
    expiresAt: Date,
  ): Promise<boolean>;

  releaseGlobalSendLock(ownerToken: string): Promise<void>;
}
