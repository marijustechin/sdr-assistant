import { normalizeDomain } from '../communication-history/communication-history.addresses.js';

import type {
  ProfileAssociation,
  RecipientProfileEmail,
  RecipientProfileEvidence,
} from './first-contact.types.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== ''
    ? value.trim()
    : null;
}

function parseEmails(value: unknown): RecipientProfileEmail[] {
  if (!Array.isArray(value)) return [];

  const emails: RecipientProfileEmail[] = [];

  for (const entry of value) {
    if (!isRecord(entry)) continue;

    const address = text(entry.value);
    if (address === null) continue;

    emails.push({
      value: address,
      label: text(entry.label),
      sourceUrl: text(entry.sourceUrl),
    });
  }

  return emails;
}

/**
 * Parses one `researches.result.companies[]` entry. The shape is already
 * persisted Stage 04 output; an unexpected or incomplete entry yields `null`
 * rather than guessed values.
 */
export function parseRecipientProfile(
  value: unknown,
): RecipientProfileEvidence | null {
  if (!isRecord(value)) return null;

  const domain = text(value.domain);
  const company = value.company;

  if (domain === null || !isRecord(company)) return null;

  return {
    domain,
    legalName: text(company.legalName),
    code: text(company.code),
    vat: text(company.vat),
    address: text(company.address),
    city: text(company.city),
    country: text(company.country),
    emails: parseEmails(company.emails),
  };
}

/** Parses the persisted Stage 04 profile array in its original company order. */
export function parseRecipientProfiles(
  result: unknown,
): (RecipientProfileEvidence | null)[] {
  if (!isRecord(result) || !Array.isArray(result.companies)) return [];

  return result.companies.map(parseRecipientProfile);
}

function normalizedDomain(value: string | null): string | null {
  if (value === null) return null;

  const normalized = normalizeDomain(value);

  return normalized === null ? null : normalized.replace(/^www\./, '');
}

/**
 * Validates that the Stage 04 profile, Stage 05 result and prepared recipient
 * all describe the same company domain before profile evidence is consumed.
 */
export function profileAssociation(input: {
  readonly profileDomain: string | null;
  readonly recipientDomain: string;
  readonly qualificationDomain: string | null;
}): ProfileAssociation {
  if (input.profileDomain === null) return 'MISSING';

  const profile = normalizedDomain(input.profileDomain);
  const recipient = normalizedDomain(input.recipientDomain);
  const qualification = normalizedDomain(input.qualificationDomain);

  if (profile === null || recipient === null) return 'MISMATCH';

  if (qualification !== null && qualification !== recipient) {
    return 'MISMATCH';
  }

  return profile === recipient ? 'MATCHED' : 'MISMATCH';
}
