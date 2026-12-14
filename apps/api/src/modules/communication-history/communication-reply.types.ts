/** Wire and persistence vocabulary for linked inbound replies. */

export const COMMUNICATION_REPLY_CATEGORIES = [
  'INTERESTED',
  'QUESTION',
  'NEGATIVE',
  'AUTO_REPLY',
  'OPT_OUT',
  'OTHER',
] as const;

export type CommunicationReplyCategory =
  (typeof COMMUNICATION_REPLY_CATEGORIES)[number];

export type CommunicationReplyStatus = 'PENDING' | 'ASSESSED' | 'FAILED';

export type CommunicationReplySummary = {
  readonly total: number;
  readonly repliedCompanies: number;
  readonly interested: number;
  readonly questions: number;
  readonly negative: number;
  readonly autoReplies: number;
  readonly optOuts: number;
  readonly other: number;
  readonly pending: number;
  readonly failed: number;
};

export type CommunicationReplyItem = {
  readonly id: string;
  readonly category: CommunicationReplyCategory | null;
  readonly summary: string | null;
  readonly optOut: boolean;
  readonly status: CommunicationReplyStatus;
  readonly failureCode: string | null;
  readonly companyName: string;
  readonly companyDomain: string;
  readonly fromAddress: string;
  readonly subject: string;
  readonly receivedAt: string | null;
};

export type CommunicationReplyView = {
  readonly summary: CommunicationReplySummary;
  readonly items: readonly CommunicationReplyItem[];
};

export const EMPTY_COMMUNICATION_REPLY_VIEW: CommunicationReplyView = {
  summary: {
    total: 0,
    repliedCompanies: 0,
    interested: 0,
    questions: 0,
    negative: 0,
    autoReplies: 0,
    optOuts: 0,
    other: 0,
    pending: 0,
    failed: 0,
  },
  items: [],
};

/** One linked message waiting for or retrying interpretation. */
export type PendingReply = {
  readonly id: string;
  readonly messageId: string;
  readonly researchId: string;
  readonly sendId: string;
  readonly companyName: string;
  readonly productName: string;
  readonly outboundSubject: string | null;
  readonly replySubject: string;
  readonly attemptCount: number;
  readonly status: CommunicationReplyStatus;
};

export type ReplyAssessmentSuccess = {
  readonly ok: true;
  readonly category: CommunicationReplyCategory;
  readonly summary: string;
  readonly optOut: boolean;
  readonly optOutScope: 'EMAIL' | 'DOMAIN';
  readonly fromAddress: string;
  readonly model: string;
  readonly promptVersion: string;
  readonly contractVersion: string;
  readonly deterministicOptOut: boolean;
  readonly optOutReasonCodes: readonly string[];
};

export type ReplyAssessmentFailure = {
  readonly ok: false;
  readonly failureCode: string;
  readonly deterministicOptOut: boolean;
  readonly optOutReasonCodes: readonly string[];
  readonly fromAddress: string | null;
};

export type ReplyAssessment = ReplyAssessmentSuccess | ReplyAssessmentFailure;
