import type { CommunicationReplyCategory } from '@/entities/research/client';

export const COMMUNICATION_REPLY_CATEGORY_LABELS: Record<
  CommunicationReplyCategory,
  string
> = {
  INTERESTED: 'Interested',
  QUESTION: 'Question',
  NEGATIVE: 'Negative',
  AUTO_REPLY: 'Automatic reply',
  OPT_OUT: 'Opt-out',
  OTHER: 'Other',
};

export const COMMUNICATION_REPLY_CATEGORY_TONES: Record<
  CommunicationReplyCategory,
  'ok' | 'error' | 'muted'
> = {
  INTERESTED: 'ok',
  QUESTION: 'ok',
  NEGATIVE: 'error',
  AUTO_REPLY: 'muted',
  OPT_OUT: 'error',
  OTHER: 'muted',
};

export function replyCategoryLabel(
  category: CommunicationReplyCategory | null,
): string {
  return category === null
    ? 'Not interpreted'
    : COMMUNICATION_REPLY_CATEGORY_LABELS[category];
}
