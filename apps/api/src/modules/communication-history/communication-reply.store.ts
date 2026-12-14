import type {
  CommunicationReplyCategory,
  CommunicationReplyView,
  PendingReply,
} from './communication-reply.types.js';

export const COMMUNICATION_REPLY_STORE = 'COMMUNICATION_REPLY_STORE';

export interface CommunicationReplyStore {
  /**
   * Creates PENDING rows for newly imported inbound messages that link to a
   * known first-contact send for this account. Idempotent by message id.
   */
  linkNewReplies(emailAccountId: string): Promise<number>;

  /** PENDING rows plus FAILED rows whose bounded retry budget is not spent. */
  listProcessable(
    emailAccountId: string,
    limit: number,
  ): Promise<PendingReply[]>;

  markAssessed(input: {
    readonly id: string;
    readonly category: CommunicationReplyCategory;
    readonly summary: string;
    readonly optOut: boolean;
    readonly model: string;
    readonly promptVersion: string;
    readonly contractVersion: string;
    readonly processedAt: Date;
  }): Promise<void>;

  markFailed(input: {
    readonly id: string;
    readonly failureCode: string;
    readonly attemptedAt: Date;
  }): Promise<void>;

  recordOptOut(input: {
    readonly scope: 'EMAIL' | 'DOMAIN';
    readonly value: string;
    readonly sourceMessageId: string;
    readonly note: string;
  }): Promise<boolean>;

  listForResearch(researchId: string): Promise<CommunicationReplyView>;
}
