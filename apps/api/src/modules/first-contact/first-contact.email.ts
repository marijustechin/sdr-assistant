import {
  classifyMailbox,
  normalizePublishedEmail,
} from '../research-communication/research-recipient-selection.js';

import type { RecipientProfileEvidence } from './first-contact.types.js';

const PUBLIC_MAILBOX_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'ymail.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'gmx.net',
  'mail.com',
  'aol.com',
]);

export const EFFECTIVE_EMAIL_SOURCES = [
  'PREPARED',
  'NORMALIZED',
  'PROFILE_OWNED_ALTERNATIVE',
  'PROFILE_LISTED_CROSS_DOMAIN',
] as const;

export type EffectiveEmailSource =
  (typeof EFFECTIVE_EMAIL_SOURCES)[number];

function emailDomain(email: string): string {
  return email.slice(email.lastIndexOf('@') + 1).trim().toLowerCase();
}

function isCompanyDomainEmail(email: string, domain: string): boolean {
  const host = emailDomain(email);
  const company = domain.trim().toLowerCase().replace(/^www\./, '');

  if (host === '' || company === '') return false;

  return host === company || host.endsWith(`.${company}`);
}

function isPublicEmail(email: string): boolean {
  return PUBLIC_MAILBOX_DOMAINS.has(emailDomain(email));
}

function hasProfileSource(
  profile: RecipientProfileEvidence | null,
  email: string,
): boolean {
  return (
    profile?.emails.some(
      (entry) =>
        normalizePublishedEmail(entry.value) === email &&
        entry.sourceUrl !== null &&
        entry.sourceUrl.trim() !== '',
    ) ?? false
  );
}

export type EffectiveEmailSelection = {
  readonly email: string;
  readonly source: EffectiveEmailSource;
};

/**
 * Resolves the same owned/profile-sourced delivery address used by policy v2.
 * It is a display/evidence helper, not an eligibility decision: policy v2 still
 * decides whether the recipient may be contacted.
 */
export function selectEffectiveEmail(input: {
  readonly domain: string;
  readonly queuePrimaryEmail: string;
  readonly profile: RecipientProfileEvidence | null;
}): EffectiveEmailSelection | null {
  const raw = input.queuePrimaryEmail.trim().toLowerCase();
  const queueEmail = normalizePublishedEmail(input.queuePrimaryEmail);

  if (queueEmail === null) return null;

  const profileEmails = (input.profile?.emails ?? [])
    .map((entry) => normalizePublishedEmail(entry.value))
    .filter((value): value is string => value !== null);

  const listedQueueEmail = hasProfileSource(input.profile, queueEmail);
  const queueOwned =
    !isPublicEmail(queueEmail) &&
    (isCompanyDomainEmail(queueEmail, input.domain) ||
      (input.profile !== null &&
        isCompanyDomainEmail(queueEmail, input.profile.domain)) ||
      listedQueueEmail);

  if (queueOwned) {
    return {
      email: queueEmail,
      source:
        raw !== queueEmail
          ? 'NORMALIZED'
          : listedQueueEmail &&
              !isCompanyDomainEmail(queueEmail, input.domain) &&
              (input.profile === null ||
                !isCompanyDomainEmail(queueEmail, input.profile.domain))
            ? 'PROFILE_LISTED_CROSS_DOMAIN'
            : 'PREPARED',
    };
  }

  const candidates = profileEmails
    .filter(
      (email) =>
        !isPublicEmail(email) &&
        (isCompanyDomainEmail(email, input.domain) ||
          (input.profile !== null &&
            isCompanyDomainEmail(email, input.profile.domain)) ||
          hasProfileSource(input.profile, email)),
    )
    .sort((left, right) => {
      const rank = (email: string): number =>
        classifyMailbox(email) === 'SALES_DEPARTMENT'
          ? 0
          : classifyMailbox(email) === 'GENERAL_MAILBOX'
            ? 1
            : 2;
      const rankDifference = rank(left) - rank(right);
      if (rankDifference !== 0) return rankDifference;

      const leftSame = isCompanyDomainEmail(left, input.domain);
      const rightSame = isCompanyDomainEmail(right, input.domain);
      if (leftSame !== rightSame) return leftSame ? -1 : 1;

      return left.localeCompare(right);
    });

  const selected = candidates[0];
  return selected === undefined
    ? null
    : { email: selected, source: 'PROFILE_OWNED_ALTERNATIVE' };
}
