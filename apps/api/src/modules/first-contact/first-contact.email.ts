import { normalizePublishedEmail } from '../research-communication/research-recipient-selection.js';

import type { RecipientProfileEvidence } from './first-contact.types.js';

/**
 * Historical source labels are retained for the wire/UI contract. The active
 * policy only produces PREPARED or NORMALIZED; profile-based ownership
 * selection was removed because Stage 05 is the authoritative recipient source.
 */
export const EFFECTIVE_EMAIL_SOURCES = [
  'PREPARED',
  'NORMALIZED',
  'PROFILE_OWNED_ALTERNATIVE',
  'PROFILE_LISTED_CROSS_DOMAIN',
] as const;

export type EffectiveEmailSource =
  (typeof EFFECTIVE_EMAIL_SOURCES)[number];

export type EffectiveEmailSelection = {
  readonly email: string;
  readonly source: EffectiveEmailSource;
};

/**
 * Resolves the prepared Stage 05 delivery address without re-qualifying its
 * ownership or mailbox category. Percent-encoded prepared addresses are decoded
 * once and validated; a malformed address yields null and is skipped as
 * ADDRESS_INVALID by the sending policy.
 */
export function selectEffectiveEmail(input: {
  readonly domain: string;
  readonly queuePrimaryEmail: string;
  readonly profile: RecipientProfileEvidence | null;
}): EffectiveEmailSelection | null {
  const raw = input.queuePrimaryEmail.trim().toLowerCase();
  const email = normalizePublishedEmail(input.queuePrimaryEmail);

  if (email === null) return null;

  return {
    email,
    source: raw === email ? 'PREPARED' : 'NORMALIZED',
  };
}
