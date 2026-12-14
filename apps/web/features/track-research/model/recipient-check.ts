import type {
  RecipientCheckCategory,
  RecipientCheckDecision,
  RecipientCheckItem,
} from '@/entities/research/client';

import { RECIPIENT_SKIP_REASON_LABELS } from './first-contact';

export const RECIPIENT_CHECK_CATEGORY_LABELS: Record<
  RecipientCheckCategory,
  string
> = {
  ELIGIBLE: 'Eligible',
  PREVIOUSLY_CONTACTED: 'Previously contacted for this product',
  OTHER_EXCLUDED: 'Other excluded',
  NOT_CHECKED: 'Not rechecked',
};

export const RECIPIENT_CHECK_DECISION_LABELS: Record<
  RecipientCheckDecision,
  string
> = {
  NO_EVIDENCE: 'no previous contact found',
  SAME_SUBJECT: 'previously contacted about the same product',
  SIMILAR_SUBJECT: 'previously contacted about a similar product',
  DIFFERENT_SUBJECT: 'different product',
  SAME_PRODUCT: 'the same product was already sent',
  DIFFERENT_PRODUCT: 'different product',
  UNCERTAIN: 'the previous contact could not be classified safely',
  INVALID: 'the previous contact could not be verified',
  INBOUND_ONLY: 'the company previously wrote to us',
  SUPPRESSED: 'suppressed or opted out',
};

export const RECIPIENT_CHECK_FAILURE_LABELS: Record<string, string> = {
  CHECK_INTERRUPTED: 'The previous recipient check was interrupted.',
  CHECK_FAILED: 'The recipient check did not complete.',
  POLICY_NOT_CONFIGURED: 'No approved sending policy is configured.',
};

export function recipientCheckItemDetail(item: RecipientCheckItem): string {
  if (item.category === 'NOT_CHECKED') {
    return 'Already sent or uncertain; not rechecked.';
  }

  if (item.skipReason !== null) {
    return RECIPIENT_SKIP_REASON_LABELS[item.skipReason];
  }

  if (item.decision !== null) {
    return RECIPIENT_CHECK_DECISION_LABELS[item.decision];
  }

  return 'The result is not available.';
}
