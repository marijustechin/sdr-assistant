import type {
  FirstContactSuppression,
  RecipientQueueItem,
} from '@/entities/research/client';

export type RecipientSuppressionState = {
  readonly suppressed: boolean;
  readonly domainSuppression: FirstContactSuppression | null;
  readonly emailSuppression: FirstContactSuppression | null;
  /** Only a manual domain entry may be removed from the recipient list. */
  readonly removableDomainSuppression: FirstContactSuppression | null;
};

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Resolves the persisted suppression entries that apply to one prepared
 * recipient. Domain entries apply to the company; email entries apply only to
 * the exact primary address. An email-level or opt-out entry is independent and
 * must never be removed implicitly by an Unsuppress action.
 */
export function recipientSuppressionState(
  suppressions: readonly FirstContactSuppression[],
  recipient: Pick<RecipientQueueItem, 'domain' | 'primaryEmail'>,
): RecipientSuppressionState {
  const domain = normalize(recipient.domain);
  const email = normalize(recipient.primaryEmail);
  const domainSuppression =
    suppressions.find(
      (entry) => entry.scope === 'DOMAIN' && normalize(entry.value) === domain,
    ) ?? null;
  const emailSuppression =
    suppressions.find(
      (entry) => entry.scope === 'EMAIL' && normalize(entry.value) === email,
    ) ?? null;

  return {
    suppressed: domainSuppression !== null || emailSuppression !== null,
    domainSuppression,
    emailSuppression,
    removableDomainSuppression:
      domainSuppression !== null && domainSuppression.reason === 'MANUAL'
        ? domainSuppression
        : null,
  };
}
