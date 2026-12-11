import type { ResearchSource, SourceCompany } from './contact-discovery.types.js';

/** Lower-cases, folds diacritics and reduces a company identity to words. */
export function normalizeIdentityName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function ownerDomainsFromAddress(address: string | null): string[] {
  if (typeof address !== 'string') return [];
  const at = address.lastIndexOf('@');
  if (at < 0) return [];
  const domain = address
    .slice(at + 1)
    .trim()
    .toLowerCase()
    .replace(/^www\./, '');
  return domain.length === 0 ? [] : [domain];
}

export function ownerCompanyNamesFromAccount(input: {
  readonly senderName: string | null;
  readonly signatureCompany: string | null;
}): string[] {
  // The signature company is the account's declared company identity. The
  // sender name is a person and is deliberately not used for company matching.
  const values = [input.signatureCompany].filter(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );
  return [...new Set(values.map(normalizeIdentityName).filter((value) => value.length >= 5))];
}

export function isOwnerDomain(
  domain: string,
  ownerDomains: readonly string[],
): boolean {
  const base = domain.trim().toLowerCase().replace(/^www\./, '');
  if (base.length === 0) return false;
  return ownerDomains.some(
    (owner) => base === owner || base.endsWith(`.${owner}`),
  );
}

function namesOverlap(left: string, right: string): boolean {
  if (left.length < 5 || right.length < 5) return false;
  return (
    left === right ||
    left.includes(right) ||
    right.includes(left)
  );
}

/**
 * Universal own-company protection based on the assigned sender identity.
 *
 * It uses only data already present in Communication settings: the sender
 * mailbox domain and the optional signature company name. No customer domain
 * or company name is hardcoded.
 */
export function isOwnCompany(
  company: SourceCompany,
  source: ResearchSource,
  contactEmails: readonly string[] = [],
): boolean {
  const companyDomain = company.domain.toLowerCase().replace(/^www\./, '');
  if (isOwnerDomain(companyDomain, source.ownerDomains)) return true;

  const companyName = normalizeIdentityName(company.name);
  if (
    source.ownerCompanyNames.some((owner) =>
      namesOverlap(companyName, owner),
    )
  ) {
    return true;
  }

  return contactEmails.some((email) => {
    const at = email.lastIndexOf('@');
    return at >= 0 && isOwnerDomain(email.slice(at + 1), source.ownerDomains);
  });
}
