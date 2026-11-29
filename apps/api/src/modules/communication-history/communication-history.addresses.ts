/**
 * Address normalization shared by indexing and query matching.
 *
 * Public mailbox-provider domains are intentionally listed here: exact email
 * matching is still allowed, but a domain-only match on one of these domains
 * would associate unrelated companies and is never allowed.
 */

export const PUBLIC_MAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.co.uk',
  'yahoo.de',
  'ymail.com',
  'rocketmail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'protonmail.com',
  'proton.me',
  'pm.me',
  'gmx.com',
  'gmx.net',
  'gmx.de',
  'web.de',
  'mail.ru',
  'inbox.ru',
  'list.ru',
  'bk.ru',
  'yandex.ru',
  'yandex.com',
  'ya.ru',
  'zoho.com',
  'zohomail.com',
  'aol.com',
  'fastmail.com',
  'tutanota.com',
  'tuta.com',
  'hey.com',
  'qq.com',
  '163.com',
  '126.com',
  'rambler.ru',
  'ukr.net',
]);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** Lowercase, trimmed address; null when the shape is not usable. */
export function normalizeAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const address = value.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(address)) return null;

  return address;
}

/** Lowercase, trimmed domain; null when the shape is not usable. */
export function normalizeDomain(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const domain = value.trim().toLowerCase().replace(/\.$/, '');
  if (!DOMAIN_PATTERN.test(domain)) return null;

  return domain;
}

export function domainOf(address: string): string | null {
  const at = address.lastIndexOf('@');
  if (at <= 0 || at === address.length - 1) return null;

  return normalizeDomain(address.slice(at + 1));
}

export function isPublicMailDomain(domain: string): boolean {
  return PUBLIC_MAIL_DOMAINS.has(domain);
}

/**
 * Normalizes a persisted participant JSON array. Duplicate addresses are
 * collapsed so a message is counted once per address per direction.
 */
export function normalizeParticipants(
  value: unknown,
): { address: string; name: string | null }[] {
  if (!Array.isArray(value)) return [];

  const result = new Map<string, { address: string; name: string | null }>();

  for (const entry of value) {
    if (entry === null || typeof entry !== 'object') continue;

    const record = entry as { address?: unknown; name?: unknown };
    const address = normalizeAddress(record.address);
    if (address === null || result.has(address)) continue;

    result.set(address, {
      address,
      name: typeof record.name === 'string' ? record.name : null,
    });
  }

  return [...result.values()];
}
