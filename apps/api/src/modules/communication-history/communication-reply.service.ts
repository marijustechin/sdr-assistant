import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  domainOf,
  isPublicMailDomain,
} from './communication-history.addresses.js';
import { CommunicationHistorySemanticService } from './communication-history.semantic.service.js';
import {
  COMMUNICATION_REPLY_STORE,
  type CommunicationReplyStore,
} from './communication-reply.store.js';
import type {
  CommunicationReplyView,
  PendingReply,
} from './communication-reply.types.js';

export const COMMUNICATION_REPLY_PROCESSOR = 'COMMUNICATION_REPLY_PROCESSOR';

/** The narrow interface mailbox synchronization needs after a successful run. */
export interface CommunicationReplyProcessor {
  processAccount(emailAccountId: string): Promise<void>;
}

const PROCESS_BATCH_LIMIT = 50;
const FALLBACK_OPT_OUT_SUMMARY =
  'The recipient asked not to receive further emails.';

@Injectable()
export class CommunicationReplyService
  implements CommunicationReplyProcessor
{
  private readonly logger = new Logger(CommunicationReplyService.name);

  constructor(
    @Inject(COMMUNICATION_REPLY_STORE)
    private readonly store: CommunicationReplyStore,
    private readonly semantic: CommunicationHistorySemanticService,
  ) {}

  /**
   * Links new inbound messages and interprets pending replies for one account.
   * Called after every successful mailbox synchronization; it never sends mail
   * and never throws out of the mailbox path.
   */
  async processAccount(emailAccountId: string): Promise<void> {
    let linked = 0;

    try {
      linked = await this.store.linkNewReplies(emailAccountId);
    } catch {
      this.logger.warn(
        `Reply linking failed for mailbox ${emailAccountId}; it will be retried after the next synchronization.`,
      );
      return;
    }

    if (linked > 0) {
      this.logger.log(
        `Linked ${linked} new reply message(s) for mailbox ${emailAccountId}.`,
      );
    }

    const pending = await this.store.listProcessable(
      emailAccountId,
      PROCESS_BATCH_LIMIT,
    );

    for (const reply of pending) {
      await this.processOne(reply);
    }
  }

  async listForResearch(researchId: string): Promise<CommunicationReplyView> {
    return this.store.listForResearch(researchId);
  }

  private async processOne(reply: PendingReply): Promise<void> {
    const assessment = await this.semantic.assessReply({
      researchId: reply.researchId,
      messageId: reply.messageId,
      companyName: reply.companyName,
      productName: reply.productName,
      outboundSubject: reply.outboundSubject,
    });

    const now = new Date();

    if (!assessment.ok) {
      if (assessment.deterministicOptOut && assessment.fromAddress !== null) {
        const recorded = await this.recordOptOut({
          scope: 'EMAIL',
          fromAddress: assessment.fromAddress,
          messageId: reply.messageId,
          note: 'Deterministic opt-out detected in a reply; the semantic provider did not complete.',
        });

        if (recorded) {
          await this.store.markAssessed({
            id: reply.id,
            category: 'OPT_OUT',
            summary: FALLBACK_OPT_OUT_SUMMARY,
            optOut: true,
            model: 'deterministic-opt-out',
            promptVersion: 'n/a',
            contractVersion: 'n/a',
            processedAt: now,
          });
          return;
        }
      }

      await this.store.markFailed({
        id: reply.id,
        failureCode: assessment.failureCode,
        attemptedAt: now,
      });
      return;
    }

    if (assessment.optOut) {
      const recorded = await this.recordOptOut({
        scope: assessment.optOutScope,
        fromAddress: assessment.fromAddress,
        messageId: reply.messageId,
        note: 'Opt-out detected in a reply to the initial email.',
      });

      if (!recorded) {
        await this.store.markFailed({
          id: reply.id,
          failureCode: 'SUPPRESSION_WRITE_FAILED',
          attemptedAt: now,
        });
        return;
      }
    }

    const deterministicOverride =
      assessment.deterministicOptOut && assessment.category !== 'OPT_OUT';

    await this.store.markAssessed({
      id: reply.id,
      category: deterministicOverride ? 'OPT_OUT' : assessment.category,
      summary: deterministicOverride
        ? FALLBACK_OPT_OUT_SUMMARY
        : assessment.summary,
      optOut: assessment.optOut,
      model: assessment.model,
      promptVersion: assessment.promptVersion,
      contractVersion: assessment.contractVersion,
      processedAt: now,
    });
  }

  private async recordOptOut(input: {
    readonly scope: 'EMAIL' | 'DOMAIN';
    readonly fromAddress: string;
    readonly messageId: string;
    readonly note: string;
  }): Promise<boolean> {
    const domain = domainOf(input.fromAddress);
    const scope =
      input.scope === 'DOMAIN' &&
      domain !== null &&
      !isPublicMailDomain(domain)
        ? 'DOMAIN'
        : 'EMAIL';
    const value = scope === 'DOMAIN' ? (domain ?? '') : input.fromAddress;

    if (value === '') return false;

    try {
      const recorded = await this.store.recordOptOut({
        scope,
        value,
        sourceMessageId: input.messageId,
        note: input.note,
      });

      if (!recorded) {
        this.logger.warn(
          `Opt-out suppression for reply ${input.messageId} was not accepted.`,
        );
      }

      return recorded;
    } catch {
      this.logger.warn(
        `Opt-out suppression for reply ${input.messageId} could not be persisted; the reply will be retried.`,
      );
      return false;
    }
  }
}
