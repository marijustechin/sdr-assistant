import { createHash } from 'node:crypto';

import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';

import { PrismaService } from '../prisma/prisma.service.js';
import type { CommunicationHistoryContract } from '../communication-history/communication-history.types.js';
import type { FirstContactHistoryPort } from './first-contact.ports.js';
import {
  evaluateRecipientEligibility,
} from './first-contact.recipient-evaluation.js';
import type {
  RecipientCheckCategoryValue,
  RecipientCheckItemView,
  RecipientCheckStateView,
  RecipientCheckSummary,
  RecipientCheckView,
} from './first-contact.recipient-check.types.js';
import type { FirstContactOptions } from './first-contact.options.js';
import {
  FIRST_CONTACT_HISTORY,
  FIRST_CONTACT_OPTIONS,
  FIRST_CONTACT_POLICY,
  FIRST_CONTACT_SEMANTIC,
  FIRST_CONTACT_STORE,
} from './first-contact.options.js';
import type {
  FirstContactPolicyGate,
  FirstContactSemanticPort,
} from './first-contact.ports.js';
import type { FirstContactStore } from './first-contact.store.js';
import { FirstContactService } from './first-contact.service.js';
import type {
  FirstContactStateView,
  LaunchContext,
  RecipientRecord,
} from './first-contact.types.js';

const CHECK_INTERRUPTED = 'CHECK_INTERRUPTED';
const CHECK_FAILED = 'CHECK_FAILED';

function isCheckApplicable(status: RecipientRecord['status']): boolean {
  return status !== 'SENT' && status !== 'UNCERTAIN' && status !== 'SENDING';
}

function categoryForOutcome(
  outcome: Awaited<
    ReturnType<typeof evaluateRecipientEligibility>
  >['outcome'],
): RecipientCheckCategoryValue {
  if (outcome.status === 'ELIGIBLE') return 'ELIGIBLE';
  if (
    outcome.decision === 'SAME_PRODUCT' ||
    outcome.decision === 'SAME_SUBJECT'
  ) {
    return 'PREVIOUSLY_CONTACTED';
  }
  return 'OTHER_EXCLUDED';
}

function readSummary(value: unknown): RecipientCheckSummary | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const keys = [
    'prepared',
    'checked',
    'previouslyContacted',
    'otherExcluded',
    'eligible',
    'notChecked',
  ] as const;

  if (keys.some((key) => typeof record[key] !== 'number')) return null;

  return {
    prepared: record.prepared as number,
    checked: record.checked as number,
    previouslyContacted: record.previouslyContacted as number,
    otherExcluded: record.otherExcluded as number,
    eligible: record.eligible as number,
    notChecked: record.notChecked as number,
  };
}

/**
 * Read-only preflight preview.
 *
 * It reuses the first-contact readiness and the shared recipient evaluator,
 * writes only a separate check snapshot and never creates an execution, sends
 * a message or changes a recipient decision. The existing semantic assessment
 * cache is used through the injected semantic port.
 */
@Injectable()
export class FirstContactRecipientCheckService {
  private readonly logger = new Logger(FirstContactRecipientCheckService.name);
  private readonly active = new Set<string>();

  constructor(
    @Inject(FIRST_CONTACT_STORE)
    private readonly store: FirstContactStore,
    @Inject(FIRST_CONTACT_HISTORY)
    private readonly history: FirstContactHistoryPort,
    @Inject(FIRST_CONTACT_SEMANTIC)
    private readonly semantic: FirstContactSemanticPort,
    @Inject(FIRST_CONTACT_POLICY)
    private readonly policy: FirstContactPolicyGate,
    @Inject(FIRST_CONTACT_OPTIONS)
    private readonly options: FirstContactOptions,
    private readonly prisma: PrismaService,
    private readonly firstContact: FirstContactService,
  ) {}

  async start(researchId: string): Promise<RecipientCheckStateView> {
    if (this.active.has(researchId)) {
      throw new ConflictException(
        'A recipient check is already running for this research.',
      );
    }

    this.active.add(researchId);
    let runStarted = false;

    try {
      const state = await this.firstContact.getState(researchId);
      this.assertReady(state);

      const context = await this.store.loadLaunchContext(researchId);
      const contract = await this.history.getContract(researchId);
      const recipients = await this.store.loadRecipients(researchId);
      const fingerprint = await this.computeFingerprint(researchId);
      const now = this.options.now();
      const totalCount = recipients.length;

      const existing = await this.prisma.researchRecipientCheck.findUnique({
        where: { researchId },
        select: { id: true },
      });

      await this.prisma.$transaction(async (transaction) => {
        if (existing !== null) {
          await transaction.researchRecipientCheckItem.deleteMany({
            where: { checkId: existing.id },
          });
        }

        await transaction.researchRecipientCheck.upsert({
          where: { researchId },
          create: {
            researchId,
            status: 'RUNNING',
            startedAt: now,
            lastProgressAt: now,
            processedCount: 0,
            totalCount,
            inputFingerprint: fingerprint,
            failureCode: null,
          },
          update: {
            status: 'RUNNING',
            startedAt: now,
            completedAt: null,
            lastProgressAt: now,
            processedCount: 0,
            totalCount,
            inputFingerprint: fingerprint,
            failureCode: null,
          },
        });
      });

      const check = await this.prisma.researchRecipientCheck.findUnique({
        where: { researchId },
        select: { id: true },
      });

      if (check === null) {
        throw new Error('The recipient check row was not created.');
      }

      const run = this.run({
        researchId,
        checkId: check.id,
        context,
        contract,
        recipients,
      });

      runStarted = true;
      void run
        .catch(() => {
          this.logger.warn(
            `Recipient check background task failed for research ${researchId}.`,
          );
        })
        .finally(() => {
          this.active.delete(researchId);
        });

      return this.get(researchId);
    } catch (error) {
      if (!runStarted) this.active.delete(researchId);
      throw error;
    }
  }

  async get(researchId: string): Promise<RecipientCheckStateView> {
    let row = await this.prisma.researchRecipientCheck.findUnique({
      where: { researchId },
      include: { items: { orderBy: { recipientId: 'asc' } } },
    });

    if (row === null) return { check: null };

    if (row.status === 'RUNNING' && !this.active.has(researchId)) {
      const now = this.options.now();
      row = await this.prisma.researchRecipientCheck.update({
        where: { id: row.id },
        data: {
          status: 'FAILED',
          completedAt: now,
          lastProgressAt: now,
          failureCode: CHECK_INTERRUPTED,
        },
        include: { items: { orderBy: { recipientId: 'asc' } } },
      });
    }

    const currentFingerprint =
      row.status === 'COMPLETED'
        ? await this.computeFingerprint(researchId).catch(() => null)
        : null;
    const stale =
      row.status === 'COMPLETED' &&
      row.inputFingerprint !== null &&
      (currentFingerprint === null ||
        row.inputFingerprint !== currentFingerprint);
    const current = row.status === 'COMPLETED' && !stale;
    const summary = current ? readSummary(row.summary) : null;
    const items: RecipientCheckItemView[] = current
      ? row.items.map((item) => ({
          recipientId: item.recipientId,
          category: item.category,
          decision: item.decision,
          skipReason: item.skipReason,
        }))
      : [];

    const check: RecipientCheckView = {
      id: row.id,
      status: row.status,
      startedAt: row.startedAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null,
      lastProgressAt: row.lastProgressAt.toISOString(),
      processedCount: row.processedCount,
      totalCount: row.totalCount,
      stale,
      lastCheckedAt:
        row.status === 'COMPLETED'
          ? (row.completedAt?.toISOString() ?? null)
          : null,
      failureCode: row.failureCode,
      summary,
      items,
    };

    return { check };
  }

  private assertReady(state: FirstContactStateView): void {
    if (state.readiness.blockingReasons.length > 0) {
      throw new ConflictException(
        this.describeBlockers(state.readiness.blockingReasons),
      );
    }

    if (state.coverage === null || !state.coverage.complete) {
      throw new ConflictException(
        'Mailbox history is incomplete. Run Check mailbox now before checking recipients.',
      );
    }
  }

  private describeBlockers(reasons: readonly string[]): string {
    const known: Record<string, string> = {
      EXECUTION_ACTIVE: 'A first-contact execution is active for this research.',
      CONTACT_DISCOVERY_ACTIVE:
        'Contact Discovery is running; wait for it to complete before checking recipients.',
      CONTACT_DISCOVERY_INCOMPLETE:
        'A newer Contact Discovery run is incomplete; resume it or run Contact Discovery again before checking recipients.',
      PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE:
        'The current published Contact Discovery run contains unresolved technical failures.',
      COMMUNICATION_NOT_CONFIGURED:
        'The initial email must be configured before checking recipients.',
      POLICY_NOT_CONFIGURED: 'No approved sending policy is configured.',
      EMAIL_ACCOUNT_UNAVAILABLE: 'The email account is unavailable.',
      EMAIL_ACCOUNT_NOT_ASSIGNED: 'No email account is assigned.',
      SMTP_NOT_VERIFIED: 'The email account is not SMTP-verified.',
      QUEUE_NOT_PREPARED: 'The recipient queue is not prepared.',
      QUEUE_SOURCE_UNVALIDATED:
        'The recipient queue is not valid for sending.',
      QUEUE_STALE: 'The recipient queue is not from the latest publication.',
      QUEUE_RECIPIENT_UNVALIDATED:
        'The recipient queue contains an unvalidated recipient.',
      QUEUE_EMPTY: 'The recipient queue is empty.',
      RESEARCH_NOT_COMPLETED: 'The research has not completed.',
    };

    return reasons
      .map(
        (reason) =>
          known[reason] ??
          `Recipient check is unavailable (${reason}).`,
      )
      .join(' ');
  }

  private async run(input: {
    readonly researchId: string;
    readonly checkId: string;
    readonly context: LaunchContext;
    readonly contract: CommunicationHistoryContract;
    readonly recipients: readonly RecipientRecord[];
  }): Promise<void> {
    const counts = {
      prepared: input.recipients.length,
      checked: 0,
      previouslyContacted: 0,
      otherExcluded: 0,
      eligible: 0,
      notChecked: 0,
    };

    try {
      for (let index = 0; index < input.recipients.length; index += 1) {
        const recipient = input.recipients[index];
        if (recipient === undefined) continue;

        let category: RecipientCheckCategoryValue;
        let decision: RecipientCheckItemView['decision'] = null;
        let skipReason: RecipientCheckItemView['skipReason'] = null;

        if (!isCheckApplicable(recipient.status)) {
          category = 'NOT_CHECKED';
          counts.notChecked += 1;
        } else {
          const evaluation = await evaluateRecipientEligibility({
            deps: {
              store: this.store,
              history: this.history,
              semantic: this.semantic,
              policy: this.policy,
              logger: this.logger,
            },
            researchId: input.researchId,
            researchProductId: input.context.research.productId,
            targetCountry: input.context.research.country,
            contract: input.contract,
            recipient,
            persistOptOut: false,
          });

          if (evaluation.failureCode !== null) {
            await this.markFailed(input.checkId, evaluation.failureCode);
            return;
          }

          category = categoryForOutcome(evaluation.outcome);
          decision = evaluation.outcome.decision;
          skipReason = evaluation.outcome.skipReason;
          counts.checked += 1;

          if (category === 'ELIGIBLE') counts.eligible += 1;
          else if (category === 'PREVIOUSLY_CONTACTED') {
            counts.previouslyContacted += 1;
          } else {
            counts.otherExcluded += 1;
          }
        }

        await this.prisma.researchRecipientCheckItem.create({
          data: {
            checkId: input.checkId,
            recipientId: recipient.id,
            category,
            decision,
            skipReason,
          },
        });

        await this.prisma.researchRecipientCheck.update({
          where: { id: input.checkId },
          data: {
            processedCount: index + 1,
            lastProgressAt: this.options.now(),
          },
        });
      }

      await this.prisma.researchRecipientCheck.update({
        where: { id: input.checkId },
        data: {
          status: 'COMPLETED',
          completedAt: this.options.now(),
          lastProgressAt: this.options.now(),
          processedCount: input.recipients.length,
          summary: counts as unknown as Prisma.InputJsonValue,
          failureCode: null,
        },
      });
    } catch {
      this.logger.warn(
        `Recipient check failed for research ${input.researchId}.`,
      );
      await this.markFailed(input.checkId, CHECK_FAILED);
    }
  }

  private async markFailed(checkId: string, failureCode: string): Promise<void> {
    const now = this.options.now();
    await this.prisma.researchRecipientCheck.update({
      where: { id: checkId },
      data: {
        status: 'FAILED',
        completedAt: now,
        lastProgressAt: now,
        failureCode,
      },
    });
  }

  /**
   * Conservative freshness fingerprint. It changes when the queue, relevant
   * settings/product, suppressions, replies or imported messages change.
   * Any such change makes the previous preview stale instead of silently
   * reusing it as a current decision.
   */
  private async computeFingerprint(researchId: string): Promise<string> {
    const [
      research,
      settings,
      recipients,
      suppressions,
      messages,
      replies,
      latestRun,
    ] = await Promise.all([
      this.prisma.research.findUnique({
        where: { id: researchId },
        select: {
          id: true,
          productId: true,
          country: true,
          status: true,
          product: {
            select: { name: true, description: true, updatedAt: true },
          },
        },
      }),
      this.prisma.researchCommunicationSettings.findUnique({
        where: { researchId },
        select: {
          emailAccountId: true,
          initialEmailSubject: true,
          initialEmailBody: true,
          recipientQueueSourceRunId: true,
        },
      }),
      this.prisma.researchRecipient.findMany({
        where: { researchId },
        select: {
          id: true,
          domain: true,
          primaryEmail: true,
          alternativeEmails: true,
          status: true,
          decision: true,
          skipReason: true,
          updatedAt: true,
        },
        orderBy: { id: 'asc' },
      }),
      this.prisma.communicationSuppression.findMany({
        select: {
          id: true,
          scope: true,
          value: true,
          reason: true,
          sourceMessageId: true,
          createdAt: true,
        },
        orderBy: { id: 'asc' },
      }),
      this.prisma.communicationMessage.aggregate({
        _count: { _all: true },
        _max: {
          createdAt: true,
          updatedAt: true,
          sentAt: true,
          receivedAt: true,
        },
      }),
      this.prisma.communicationReply.aggregate({
        _count: { _all: true },
        _max: { updatedAt: true, processedAt: true },
      }),
      this.prisma.leadQualificationRun.findFirst({
        where: { researchId, publishedAt: { not: null } },
        orderBy: { publishedAt: 'desc' },
        select: { id: true, publishedAt: true, qualificationVersion: true },
      }),
    ]);

    return createHash('sha256')
      .update(
        JSON.stringify({
          research,
          settings,
          latestRun,
          recipients,
          suppressions,
          messages,
          replies,
        }),
      )
      .digest('hex');
  }
}
