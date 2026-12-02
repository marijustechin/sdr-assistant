import { normalizeDomain } from '../communication-history/communication-history.addresses.js';

import type {
  ProfileAssociation,
  RecipientProfileEmail,
  RecipientProfileEvidence,
  RecipientStage05Evidence,
} from './first-contact.types.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== ''
    ? value.trim()
    : null;
}

function textArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .map(text)
        .filter((entry): entry is string => entry !== null)
    : [];
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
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
    commercial: {
      status: text(value.status),
      offerCount: Array.isArray(value.offers) ? value.offers.length : 0,
      sourceCount: Array.isArray(company.sources) ? company.sources.length : 0,
      contactFormUrl: text(company.contactFormUrl),
      phoneCount: Array.isArray(company.phones) ? company.phones.length : 0,
    },
  };
}

/** Parses the persisted Stage 04 profile array in its original company order. */
export function parseRecipientProfiles(
  result: unknown,
): (RecipientProfileEvidence | null)[] {
  if (!isRecord(result) || !Array.isArray(result.companies)) return [];

  return result.companies.map(parseRecipientProfile);
}

/**
 * Extracts the already-persisted Stage 05 contact-discovery evidence that the
 * policy may inspect. Unknown or missing JSON yields neutral values; nothing is
 * inferred beyond what the published result actually stored.
 */
export function parseStage05Evidence(input: {
  readonly companyName: unknown;
  readonly checks: unknown;
  readonly metadata: unknown;
}): RecipientStage05Evidence {
  const metadata = isRecord(input.metadata) ? input.metadata : {};
  const contactDiscovery = isRecord(metadata.contactDiscovery)
    ? metadata.contactDiscovery
    : {};
  const checks = isRecord(input.checks) ? input.checks : {};
  const geography = isRecord(checks.geography) ? checks.geography : {};
  const website = isRecord(checks.website) ? checks.website : {};
  const activity = isRecord(checks.activity) ? checks.activity : {};

  const phoneCountries = [
    ...new Set([
      ...records(contactDiscovery.phones).flatMap((phone) =>
        textArray(phone.countries).map((country) => country.toUpperCase()),
      ),
      ...textArray(geography.phoneCountries).map((country) =>
        country.toUpperCase(),
      ),
    ]),
  ];

  return {
    companyName: text(input.companyName),
    registrationIdentifiers: records(contactDiscovery.registrationIdentifiers)
      .map((registration) => text(registration.value))
      .filter((value): value is string => value !== null),
    addresses: records(contactDiscovery.addresses)
      .map((address) => text(address.value))
      .filter((value): value is string => value !== null),
    phoneCountries,
    targetAddressEvidence: contactDiscovery.targetAddressEvidence === true,
    targetTelephoneEvidence: contactDiscovery.targetTelephoneEvidence === true,
    foreignTelephoneEvidence: contactDiscovery.foreignTelephoneEvidence === true,
    localPresence: geography.localPresence === true,
    foreignPresence: geography.foreignPresence === true,
    conflict: geography.conflict === true,
    addressCountry: text(geography.addressCountry),
    websiteStatus: text(website.status),
    activityStatus: text(activity.status),
  };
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
