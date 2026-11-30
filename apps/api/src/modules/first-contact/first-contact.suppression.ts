import {
  isPublicMailDomain,
  normalizeAddress,
  normalizeDomain,
} from '../communication-history/communication-history.addresses.js';

import type {
  SuppressionRecord,
  SuppressionScope,
} from './first-contact.types.js';

export type NormalizedSuppression =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly message: string };

/**
 * Normalizes a manually supplied suppression target.
 *
 * An exact address is always allowed. A domain suppression is rejected for
 * public mailbox providers: blocking `gmail.com` would silently block unrelated
 * companies, so a public-provider opt-out must be expressed at the exact
 * address it came from.
 */
export function normalizeSuppressionValue(
  scope: SuppressionScope,
  value: string,
): NormalizedSuppression {
  if (scope === 'EMAIL') {
    const address = normalizeAddress(value);

    return address === null
      ? { ok: false, message: 'Enter a valid email address.' }
      : { ok: true, value: address };
  }

  const domain = normalizeDomain(value);

  if (domain === null) {
    return { ok: false, message: 'Enter a valid domain, without a scheme or path.' };
  }

  if (isPublicMailDomain(domain)) {
    return {
      ok: false,
      message:
        'A public mailbox provider domain cannot be suppressed globally; suppress the exact address instead.',
    };
  }

  return { ok: true, value: domain };
}

/** True when one stored suppression covers the recipient's addresses/domain. */
export function suppressionMatches(
  suppression: Pick<SuppressionRecord, 'scope' | 'value'>,
  input: {
    readonly addresses: readonly string[];
    readonly domain: string;
  },
): boolean {
  if (suppression.scope === 'EMAIL') {
    return input.addresses.some(
      (address) => normalizeAddress(address) === suppression.value,
    );
  }

  return normalizeDomain(input.domain) === suppression.value;
}
