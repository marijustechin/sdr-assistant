import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { OutreachMessageBuilder } from '../outreach-email/outreach-message.builder.js';
import { CommunicationReplyService } from '../communication-history/communication-reply.service.js';
import { EMPTY_COMMUNICATION_REPLY_VIEW } from '../communication-history/communication-reply.types.js';

import type {
  FirstContactBodyCipher,
  FirstContactDeliveryPort,
  FirstContactHistoryPort,
  FirstContactMailboxPort,
  FirstContactMessageIds,
  FirstContactPolicyGate,
  FirstContactSemanticPort,
} from './first-contact.ports.js';
import {
  FIRST_CONTACT_BODY_CIPHER,
  FIRST_CONTACT_DELIVERY,
  FIRST_CONTACT_FAILURE,
  FIRST_CONTACT_HISTORY,
  FIRST_CONTACT_MAILBOX,
  FIRST_CONTACT_MESSAGE_IDS,
  FIRST_CONTACT_OPTIONS,
  FIRST_CONTACT_POLICY,
  FIRST_CONTACT_SEMANTIC,
  FIRST_CONTACT_STORE,
  type FirstContactOptions,
} from './first-contact.options.js';
import { runFirstContactPreflight } from './first-contact.preflight.js';
import type { FirstContactDeps } from './first-contact.runtime.js';
import {
  isActiveExecution,
  isExecutionDue,
  resumeStatusFor,
} from './first-contact.schedule.js';
import { runFirstContactSend } from './first-contact.send.js';
import { isPolicyConfiguredFor } from './first-contact.policy.adapter.js';
import {
  contactDiscoveryActivationBlockers,
  contactDiscoveryActivationMessage,
} from './first-contact.contact-discovery.js';
import type { FirstContactStore } from './first-contact.store.js';
import {
  normalizeSuppressionValue,
} from './first-contact.suppression.js';
import type {
  ExecutionRecord,
  FirstContactReadiness,
  FirstContactStateView,
  LaunchContext,
  SuppressionRecord,
  SuppressionScope,
  StartFirstContactInput,
} from './first-contact.types.js';

function queueBlockedMessage(reason: string | null): string {
  switch (reason) {
    case 'QUEUE_STALE':
      return 'The prepared queue does not belong to the latest published qualification run.';
    case 'QUEUE_SOURCE_UNVALIDATED':
      return 'The published qualification run was not validated for communication.';
    case 'QUEUE_RECIPIENT_UNVALIDATED':
      return 'The prepared queue contains a recipient that is not a validated HIGH company contact.';
    case 'QUEUE_RECIPIENT_OWN_COMPANY':
      return 'The prepared queue contains the sender own company after the account assignment changed.';
    case 'QUEUE_EMPTY':
      return 'The prepared queue is empty.';
    default:
      return 'The prepared queue is not validated for communication.';
  }
}

/**
 * Durable first-contact execution core.
 *
 * This service owns start/schedule, interval pacing, preflight, eligibility,
 * the serialized SMTP send, suppression and pause/resume/cancel. It is not
 * registered in the application at SDR-012.1: no controller and no scheduler are
 * wired, and the default policy gate denies sending, so merely starting the API
 * cannot activate live first contact.
 */
@Injectable()
export class FirstContactService {
  private readonly logger = new Logger(FirstContactService.name);
  private readonly deps: FirstContactDeps;

  constructor(
    @Inject(FIRST_CONTACT_STORE)
    private readonly store: FirstContactStore,
    @Inject(FIRST_CONTACT_MAILBOX)
    mailbox: FirstContactMailboxPort,
    @Inject(FIRST_CONTACT_HISTORY)
    history: FirstContactHistoryPort,
    @Inject(FIRST_CONTACT_SEMANTIC)
    semantic: FirstContactSemanticPort,
    @Inject(FIRST_CONTACT_DELIVERY)
    delivery: FirstContactDeliveryPort,
    @Inject(FIRST_CONTACT_POLICY)
    private readonly policy: FirstContactPolicyGate,
    @Inject(FIRST_CONTACT_MESSAGE_IDS)
    messageIds: FirstContactMessageIds,
    @Inject(FIRST_CONTACT_BODY_CIPHER)
    cipher: FirstContactBodyCipher,
    @Inject(FIRST_CONTACT_OPTIONS)
    private readonly options: FirstContactOptions,
    builder: OutreachMessageBuilder,
    @Optional()
    @Inject(CommunicationReplyService)
    private readonly replies?: CommunicationReplyService,
  ) {
    this.deps = {
      store: this.store,
      mailbox,
      history,
      semantic,
      delivery,
      policy: this.policy,
      messageIds,
      cipher,
      options: this.options,
      builder,
      logger: this.logger,
    };
  }

  /**
   * Starts now or schedules one execution. A terminal execution for the same
   * research is re-armed; its `SENT`/`UNCERTAIN` recipients and every delivery
   * attempt are preserved, while non-terminal recipients are re-evaluated.
   */
  async start(input: StartFirstContactInput): Promise<FirstContactStateView> {
    const now = this.options.now();

    if (
      !Number.isInteger(input.intervalMinutes) ||
      input.intervalMinutes < this.options.minIntervalMinutes ||
      input.intervalMinutes > this.options.maxIntervalMinutes
    ) {
      throw new BadRequestException(
        `The sending interval must be a whole number of minutes between ${this.options.minIntervalMinutes} and ${this.options.maxIntervalMinutes}.`,
      );
    }

    if (!input.acknowledgeCoverage) {
      throw new BadRequestException(
        'The mailbox-history coverage limitation must be acknowledged before starting first contact.',
      );
    }

    let scheduledAt: Date;

    if (input.mode === 'NOW') {
      scheduledAt = now;
    } else {
      if (
        input.scheduledAt === null ||
        Number.isNaN(input.scheduledAt.getTime())
      ) {
        throw new BadRequestException(
          'A valid scheduled start date and time is required.',
        );
      }

      if (input.scheduledAt.getTime() <= now.getTime()) {
        throw new BadRequestException(
          'The scheduled start must be in the future.',
        );
      }

      scheduledAt = input.scheduledAt;
    }

    const context = await this.store.loadLaunchContext(input.researchId);
    this.assertLaunchable(context);

    if (
      context.execution !== null &&
      isActiveExecution(context.execution.status)
    ) {
      throw new ConflictException(
        'A first-contact execution is already active for this research.',
      );
    }

    const executionInput = {
      researchId: input.researchId,
      emailAccountId: context.account?.id ?? '',
      startMode: input.mode,
      scheduledAt,
      intervalMinutes: input.intervalMinutes,
      policyVersion:
        this.policy.versionFor?.(input.researchId) ?? this.policy.version(),
      queueSourceRunId: context.settings?.queueSourceRunId ?? null,
      coverageAcknowledgedAt: now,
    };

    let created: ExecutionRecord;

    if (context.execution !== null) {
      await this.store.recoverStaleSends({
        now,
        maxAgeMs: 0,
        executionId: context.execution.id,
      });

      const reset = await this.store.resetExecution(
        context.execution.id,
        executionInput,
      );

      if (reset === null) {
        throw new ConflictException(
          'The execution changed while it was being restarted; refresh and try again.',
        );
      }

      created = reset;
    } else {
      created = await this.store.createExecution(executionInput);
    }

    await this.store.resetRecipientsForRestart(input.researchId);

    this.logger.log(
      `First-contact execution ${created.id} for research ${input.researchId} is ${input.mode === 'NOW' ? 'due now' : 'scheduled'}.`,
    );

    return this.getState(input.researchId);
  }

  /** Stops future SMTP exchanges; an exchange already in progress finishes. */
  async pause(researchId: string): Promise<FirstContactStateView> {
    const execution = await this.requireExecution(researchId);
    const now = this.options.now();

    if (
      execution.status !== 'SCHEDULED' &&
      execution.status !== 'PREFLIGHT' &&
      execution.status !== 'RUNNING'
    ) {
      throw new ConflictException(
        'Only a scheduled, preflight or running execution can be paused.',
      );
    }

    const updated = await this.store.transitionExecution(
      execution.id,
      ['SCHEDULED', 'PREFLIGHT', 'RUNNING'],
      'PAUSED',
      { stoppedAt: now, leaseToken: null, leaseUntil: null },
    );

    if (!updated) {
      throw new ConflictException(
        'The execution changed while it was being paused; refresh and try again.',
      );
    }

    return this.getState(researchId);
  }

  /** Resumes a paused execution without losing its remaining interval. */
  async resume(researchId: string): Promise<FirstContactStateView> {
    const execution = await this.requireExecution(researchId);
    const context = await this.store.loadLaunchContext(researchId);

    if (!context.queueValidation.validated) {
      throw new ConflictException(
        queueBlockedMessage(context.queueValidation.reason),
      );
    }

    if (execution.status !== 'PAUSED') {
      throw new ConflictException('Only a paused execution can be resumed.');
    }

    const now = this.options.now();
    const target = resumeStatusFor(execution);
    const nextSendAt =
      target === 'RUNNING'
        ? new Date(
            Math.max(
              now.getTime(),
              (execution.nextSendAt ?? now).getTime(),
            ),
          )
        : undefined;

    const updated = await this.store.transitionExecution(
      execution.id,
      ['PAUSED'],
      target,
      {
        stoppedAt: null,
        ...(nextSendAt === undefined ? {} : { nextSendAt }),
      },
    );

    if (!updated) {
      throw new ConflictException(
        'The execution changed while it was being resumed; refresh and try again.',
      );
    }

    return this.getState(researchId);
  }

  /**
   * Cancels the execution. Unattempted eligible recipients return to the queue;
   * `SENT`/`UNCERTAIN` and every delivery attempt are preserved.
   */
  async cancel(researchId: string): Promise<FirstContactStateView> {
    const execution = await this.requireExecution(researchId);
    const now = this.options.now();

    if (!isActiveExecution(execution.status)) {
      throw new ConflictException(
        'Only an active execution can be cancelled.',
      );
    }

    const updated = await this.store.transitionExecution(
      execution.id,
      ['SCHEDULED', 'PREFLIGHT', 'RUNNING', 'PAUSED'],
      'CANCELLED',
      {
        stoppedAt: now,
        nextSendAt: null,
        completedAt: null,
        leaseToken: null,
        leaseUntil: null,
      },
    );

    if (!updated) {
      throw new ConflictException(
        'The execution changed while it was being cancelled; refresh and try again.',
      );
    }

    const recipients = await this.store.loadRecipients(researchId);

    for (const recipient of recipients) {
      if (recipient.status !== 'ELIGIBLE') continue;

      await this.store.transitionRecipient(recipient.id, ['ELIGIBLE'], 'PREPARED', {
        decision: null,
        skipReason: null,
        evidenceSignature: null,
        evidenceMessageIds: [],
      });
    }

    return this.getState(researchId);
  }

  /** One lightweight tick. At most one SMTP exchange happens per tick. */
  async tick(): Promise<void> {
    const now = this.options.now();

    try {
      const recovered = await this.store.recoverStaleSends({
        now,
        maxAgeMs: this.options.staleSendMs,
      });

      if (recovered.attempts > 0) {
        this.logger.warn(
          `Recovered ${recovered.attempts} interrupted first-contact attempt(s) as uncertain.`,
        );
      }
    } catch {
      this.logger.warn('First-contact interrupted-send recovery failed.');
    }

    let due: ExecutionRecord[] = [];

    try {
      due = await this.store.listRunnableExecutions(
        now,
        this.options.maxExecutionsPerTick,
      );
    } catch {
      this.logger.warn('First-contact execution discovery failed.');
      return;
    }

    for (const dueExecution of due) {
      if (dueExecution.status === 'PAUSED') continue;

      let sent = false;

      try {
        const context = await this.store.loadLaunchContext(
          dueExecution.researchId,
        );
        const execution = context.execution;

        if (execution === null || !isExecutionDue(execution, now)) continue;

        if (!context.queueValidation.validated) {
          this.logger.warn(
            `First-contact execution ${execution.id} skipped: ${queueBlockedMessage(
              context.queueValidation.reason,
            )}`,
          );
          continue;
        }

        const leaseToken = randomUUID();
        const leaseMs =
          execution.status === 'RUNNING'
            ? this.options.sendLeaseMs
            : this.options.preflightLeaseMs;
        const acquired = await this.store.acquireExecutionLease(
          execution.id,
          leaseToken,
          now,
          new Date(now.getTime() + leaseMs),
        );

        if (!acquired) continue;

        try {
          if (
            execution.status === 'SCHEDULED' ||
            execution.status === 'PREFLIGHT'
          ) {
            await runFirstContactPreflight(this.deps, execution, now);
          } else if (execution.status === 'RUNNING') {
            const result = await runFirstContactSend(
              this.deps,
              execution,
              leaseToken,
              now,
            );
            sent = result.sent;
          }
        } finally {
          await this.store.releaseExecutionLease(execution.id, leaseToken);
        }
      } catch {
        this.logger.warn(
          `First-contact execution ${dueExecution.id} could not be processed; it remains durable and will be retried.`,
        );
      }

      if (sent) break;
    }
  }

  async getState(researchId: string): Promise<FirstContactStateView> {
    const context = await this.store.loadLaunchContext(researchId);
    const [counts, suppressions, coverage, replies] = await Promise.all([
      this.store.countRecipients(researchId),
      this.store.listSuppressions(),
      this.deps.mailbox.getCoverage().catch(() => null),
      this.replies === undefined
        ? Promise.resolve(EMPTY_COMMUNICATION_REPLY_VIEW)
        : this.replies
            .listForResearch(researchId)
            .catch(() => EMPTY_COMMUNICATION_REPLY_VIEW),
    ]);
    const execution =
      context.execution === null
        ? null
        : context.execution.preflightCompletedAt === null &&
            context.execution.status !== 'FAILED'
          ? { ...context.execution, coverageSnapshot: null }
          : context.execution;

    return {
      execution,
      counts,
      readiness: this.buildReadiness(context),
      suppressionCount: suppressions.length,
      coverage,
      replies,
    };
  }

  async listSuppressions(): Promise<SuppressionRecord[]> {
    return this.store.listSuppressions();
  }

  /**
   * Adds a manual suppression. Only exact addresses and non-public domains are
   * accepted; opt-out-derived entries are created by the eligibility path, not
   * here. The semantic layer cannot remove or override an entry.
   */
  async addSuppression(input: {
    readonly scope: SuppressionScope;
    readonly value: string;
    readonly note?: string;
  }): Promise<SuppressionRecord> {
    const normalized = normalizeSuppressionValue(input.scope, input.value);

    if (!normalized.ok) {
      throw new BadRequestException(normalized.message);
    }

    return this.store.createSuppression({
      scope: input.scope,
      value: normalized.value,
      reason: 'MANUAL',
      note: input.note?.trim() === '' ? null : (input.note?.trim() ?? null),
      sourceMessageId: null,
    });
  }

  async removeSuppression(id: string): Promise<void> {
    const removed = await this.store.deleteSuppression(id);

    if (!removed) {
      throw new NotFoundException('Suppression not found.');
    }
  }

  private async requireExecution(researchId: string) {
    const execution = await this.store.findExecution(researchId);

    if (execution === null) {
      throw new NotFoundException(
        'No first-contact execution exists for this research.',
      );
    }

    return execution;
  }

  private assertLaunchable(context: LaunchContext): void {
    if (context.research.status !== 'COMPLETED') {
      throw new ConflictException(
        'First contact can start only after the research has completed.',
      );
    }

    if (
      context.settings === null ||
      context.settings.emailAccountId === null
    ) {
      throw new ConflictException(
        'Assign an email account before starting first contact.',
      );
    }

    if (context.account === null) {
      throw new ConflictException(
        'The assigned email account is no longer available.',
      );
    }

    if (!context.account.enabled) {
      throw new ConflictException(
        'Only an enabled email account can start first contact.',
      );
    }

    if (context.account.smtpVerificationStatus !== 'VERIFIED') {
      throw new ConflictException(
        'Test the saved SMTP configuration before starting first contact.',
      );
    }

    if (
      context.settings.subject === null ||
      context.settings.subject.trim() === '' ||
      context.settings.body === null ||
      context.settings.body.trim() === ''
    ) {
      throw new ConflictException(
        'Save the initial email subject and message before starting first contact.',
      );
    }

    if (
      context.settings.queueSourceRunId === null ||
      context.queueRecipientCount === 0 ||
      context.queueRecipientCount !== context.recipientCount
    ) {
      throw new ConflictException(
        'The prepared recipient queue is missing or does not match its published Stage 05 run.',
      );
    }

    if (!context.queueValidation.validated) {
      throw new ConflictException(
        queueBlockedMessage(context.queueValidation.reason),
      );
    }

    const contactDiscoveryBlockers = contactDiscoveryActivationBlockers({
      activeRunId: context.contactDiscoveryActiveRunId,
      latestRunId: context.latestContactDiscoveryRunId,
      latestPublishedRunId: context.latestPublishedRunId,
      publishedTechnicalFailureCount:
        context.publishedContactDiscoveryTechnicalFailureCount,
    });
    if (contactDiscoveryBlockers.length > 0) {
      throw new ConflictException(
        contactDiscoveryActivationMessage(contactDiscoveryBlockers[0]),
      );
    }

    if (!isPolicyConfiguredFor(this.policy, context.research.id)) {
      throw new ConflictException(
        'No approved jurisdiction-specific sending policy is configured, so first contact cannot start.',
      );
    }

    const launch = this.policy.assertLaunchAllowed({
      researchId: context.research.id,
      targetCountry: context.research.country,
      coverageAcknowledged: true,
    });

    if (!launch.allowed) {
      throw new ConflictException(launch.message);
    }
  }

  private buildReadiness(context: LaunchContext): FirstContactReadiness {
    const reasons: string[] = [];
    const account = context.account;

    if (context.research.status !== 'COMPLETED') {
      reasons.push(FIRST_CONTACT_FAILURE.RESEARCH_NOT_COMPLETED);
    }

    if (
      context.settings === null ||
      context.settings.emailAccountId === null
    ) {
      reasons.push('EMAIL_ACCOUNT_NOT_ASSIGNED');
    } else if (account === null) {
      reasons.push(FIRST_CONTACT_FAILURE.EMAIL_ACCOUNT_UNAVAILABLE);
    } else {
      if (!account.enabled) {
        reasons.push(FIRST_CONTACT_FAILURE.EMAIL_ACCOUNT_UNAVAILABLE);
      }
      if (account.smtpVerificationStatus !== 'VERIFIED') {
        reasons.push(FIRST_CONTACT_FAILURE.SMTP_NOT_VERIFIED);
      }
    }

    if (
      context.settings === null ||
      context.settings.subject === null ||
      context.settings.subject.trim() === '' ||
      context.settings.body === null ||
      context.settings.body.trim() === ''
    ) {
      reasons.push(FIRST_CONTACT_FAILURE.COMMUNICATION_NOT_CONFIGURED);
    }

    if (
      context.settings === null ||
      context.settings.queueSourceRunId === null ||
      context.queueRecipientCount === 0 ||
      context.queueRecipientCount !== context.recipientCount
    ) {
      reasons.push(FIRST_CONTACT_FAILURE.QUEUE_NOT_PREPARED);
    }

    if (
      !context.queueValidation.validated &&
      context.queueValidation.reason !== null &&
      context.queueValidation.reason !== FIRST_CONTACT_FAILURE.QUEUE_NOT_PREPARED &&
      !reasons.includes(context.queueValidation.reason)
    ) {
      reasons.push(context.queueValidation.reason);
    }

    reasons.push(
      ...contactDiscoveryActivationBlockers({
        activeRunId: context.contactDiscoveryActiveRunId,
        latestRunId: context.latestContactDiscoveryRunId,
        latestPublishedRunId: context.latestPublishedRunId,
        publishedTechnicalFailureCount:
          context.publishedContactDiscoveryTechnicalFailureCount,
      }),
    );

    if (!isPolicyConfiguredFor(this.policy, context.research.id)) {
      reasons.push(FIRST_CONTACT_FAILURE.POLICY_NOT_CONFIGURED);
    } else {
      const launch = this.policy.assertLaunchAllowed({
        researchId: context.research.id,
        targetCountry: context.research.country,
        coverageAcknowledged: true,
      });

      if (!launch.allowed && launch.code !== 'POLICY_NOT_CONFIGURED') {
        reasons.push(launch.code);
      }
    }

    if (
      context.execution !== null &&
      isActiveExecution(context.execution.status)
    ) {
      reasons.push('EXECUTION_ACTIVE');
    }

    return {
      researchCompleted: context.research.status === 'COMPLETED',
      publishedRunId: context.settings?.queueSourceRunId ?? null,
      recipientsPrepared:
        context.settings?.queueSourceRunId !== null &&
        context.settings?.queueSourceRunId !== undefined &&
        context.queueRecipientCount > 0 &&
        context.queueRecipientCount === context.recipientCount,
      recipientCount: context.recipientCount,
      account:
        account === null
          ? null
          : {
              id: account.id,
              name: account.name,
              emailAddress: account.emailAddress,
              enabled: account.enabled,
              smtpVerificationStatus: account.smtpVerificationStatus,
            },
      initialEmailConfigured:
        context.settings !== null &&
        context.settings.subject !== null &&
        context.settings.subject.trim() !== '' &&
        context.settings.body !== null &&
        context.settings.body.trim() !== '',
      attachmentCount: context.attachments.length,
      policyConfigured: isPolicyConfiguredFor(
        this.policy,
        context.research.id,
      ),
      blockingReasons: reasons,
    };
  }
}
