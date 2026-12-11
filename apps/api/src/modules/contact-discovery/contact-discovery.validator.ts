import type {
  ContactKind,
  ContactPage,
  ContactSourceType,
  LlmAnswer,
  LlmContact,
  ValidatedContact,
} from './contact-discovery.types.js';

const EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
const AUTOMATED_LOCAL_PARTS = new Set([
  'abuse',
  'postmaster',
  'hostmaster',
  'webmaster',
  'security',
  'privacy',
  'noreply',
  'no-reply',
  'donotreply',
  'do-not-reply',
  'bounce',
  'mailer-daemon',
]);
const CONTACT_KINDS = new Set<ContactKind>([
  'general',
  'sales',
  'purchasing',
  'management',
  'other',
]);

export function normalizeEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) return null;
  if (email.length > 320) return null;
  return email;
}

export function isAutomatedMailbox(email: string): boolean {
  const local = email.split('@')[0] ?? '';
  return AUTOMATED_LOCAL_PARTS.has(local);
}

export function normalizeWebsite(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function hostOf(value: string): string | null {
  try {
    return new URL(value).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

export function isFirstPartyHost(pageUrl: string, companyDomain: string | null): boolean {
  const pageHost = hostOf(pageUrl);
  if (pageHost === null) return false;
  const domain = companyDomain?.replace(/^www\./, '').toLowerCase() ?? null;
  if (domain === null || domain.length === 0) return false;
  return pageHost === domain || pageHost.endsWith(`.${domain}`);
}

/**
 * Exa library place pages are search-provider records, not a company page or a
 * catalogue card. They can be evidence for a research list, but they are not
 * strong enough to make a contact send-eligible.
 */
export function isWeakContactSource(pageUrl: string): boolean {
  const host = hostOf(pageUrl);
  return host === 'exa.ai' || host?.endsWith('.exa.ai') === true;
}

function fold(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

function pageText(page: ContactPage): string {
  return `${page.markdown}\n${page.links.join('\n')}`;
}

function findPage(pages: readonly ContactPage[], url: string): ContactPage | null {
  const direct = pages.find((page) => page.url === url);
  if (direct !== undefined) return direct;
  const normalized = (() => {
    try {
      return new URL(url).toString();
    } catch {
      return null;
    }
  })();
  if (normalized === null) return null;
  return pages.find((page) => page.url === normalized) ?? null;
}

function normalizeKind(value: unknown): ContactKind {
  return typeof value === 'string' && CONTACT_KINDS.has(value as ContactKind)
    ? (value as ContactKind)
    : 'other';
}

function normalizeBelongsToCompany(
  value: unknown,
): 'yes' | 'uncertain' | 'no' {
  return value === 'yes' || value === 'no' ? value : 'uncertain';
}

function normalizeSourceType(value: unknown): ContactSourceType | null {
  return value === 'first-party' || value === 'directory' ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Parses the model answer without trusting it. Invalid JSON or a missing
 * shape returns null and is treated as a technical provider failure by the
 * runner; individual invalid contacts are dropped.
 */
export function parseLlmAnswer(content: string): LlmAnswer | null {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return null;
  }

  const root = asRecord(parsed);
  if (root === null) return null;

  const commercialFit =
    root.commercialFit === 'fit' ||
    root.commercialFit === 'uncertain' ||
    root.commercialFit === 'mismatch'
      ? root.commercialFit
      : 'uncertain';

  const commercialReason =
    typeof root.commercialReason === 'string' &&
    root.commercialReason.trim().length > 0
      ? root.commercialReason.trim()
      : null;

  const contacts: LlmContact[] = [];
  const entries = Array.isArray(root.contacts) ? root.contacts : [];

  for (const entry of entries) {
    const record = asRecord(entry);
    if (record === null) continue;

    const email =
      typeof record.email === 'string' ? normalizeEmail(record.email) : null;
    if (email === null) continue;

    const sourceUrl =
      typeof record.sourceUrl === 'string' ? record.sourceUrl.trim() : '';
    const quote = typeof record.quote === 'string' ? record.quote.trim() : '';
    if (sourceUrl.length === 0 || quote.length === 0) continue;

    contacts.push({
      email,
      kind: normalizeKind(record.kind),
      person:
        typeof record.person === 'string' && record.person.trim().length > 0
          ? record.person.trim()
          : null,
      role:
        typeof record.role === 'string' && record.role.trim().length > 0
          ? record.role.trim()
          : null,
      sourceUrl,
      quote,
      belongsToCompany: normalizeBelongsToCompany(record.belongsToCompany),
      sourceType: normalizeSourceType(record.sourceType) ?? 'directory',
    });
  }

  return { commercialFit, commercialReason, contacts };
}

/**
 * Checks that every retained contact is grounded in a supplied page.
 *
 * The program does not infer that an address belongs to the company: that is
 * the model's semantic assessment (`belongsToCompany`). The program only
 * proves that the email, the URL and the quote exist and that the address is
 * not an automated mailbox.
 */
export function validateContacts(
  answer: LlmAnswer,
  pages: readonly ContactPage[],
  companyDomain: string | null,
  maxContacts: number,
): ValidatedContact[] {
  const result: ValidatedContact[] = [];
  const seen = new Set<string>();

  for (const contact of answer.contacts) {
    if (result.length >= maxContacts) break;
    if (seen.has(contact.email)) continue;
    if (isAutomatedMailbox(contact.email)) continue;
    if (contact.belongsToCompany === 'no') continue;

    const page = findPage(pages, contact.sourceUrl);
    if (page === null) continue;

    const text = fold(pageText(page));
    if (!text.includes(contact.email)) continue;
    if (!text.includes(fold(contact.quote))) continue;

    const sourceType: ContactSourceType = isFirstPartyHost(
      page.url,
      companyDomain,
    )
      ? 'first-party'
      : 'directory';

    seen.add(contact.email);
    result.push({
      email: contact.email,
      kind: contact.kind,
      person: contact.person,
      role: contact.role,
      sourceUrl: page.url,
      quote: contact.quote,
      sourceType,
      belongsToCompany: contact.belongsToCompany,
      confirmed:
        contact.belongsToCompany === 'yes' &&
        !isWeakContactSource(page.url),
    });
  }

  return result;
}
