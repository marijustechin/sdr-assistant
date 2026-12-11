/**
 * Current-sender own-company check shared by queue preparation and the
 * First Contact gate. It deliberately reads the account assigned now, so an
 * account assigned or changed after Contact Discovery cannot make the sender's
 * own company send-eligible.
 */
export type OwnerIdentity = {
  readonly domains: readonly string[];
  readonly names: readonly string[];
};

export function ownerIdentityFromAccount(account: {
  readonly emailAddress: string;
  readonly signatureCompany: string | null;
} | null): OwnerIdentity {
  if (account === null) return { domains: [], names: [] };
  const at = account.emailAddress.lastIndexOf('@');
  const domain =
    at < 0
      ? ''
      : account.emailAddress.slice(at + 1).trim().toLowerCase().replace(/^www\./, '');
  const name = normalizeIdentityName(account.signatureCompany ?? '');
  return {
    domains: domain.length === 0 ? [] : [domain],
    names: name.length >= 5 ? [name] : [],
  };
}

export function normalizeIdentityName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function isOwnerDomain(domain: string, ownerDomains: readonly string[]): boolean {
  const base = domain.trim().toLowerCase().replace(/^www\./, '');
  if (base.length === 0) return false;
  return ownerDomains.some(
    (owner) => base === owner || base.endsWith(`.${owner}`),
  );
}

function namesOverlap(left: string, right: string): boolean {
  if (left.length < 5 || right.length < 5) return false;
  return left === right || left.includes(right) || right.includes(left);
}

export function isOwnerCompany(
  input: {
    readonly domain: string | null;
    readonly companyName: string | null;
    readonly emails?: readonly string[];
  },
  owner: OwnerIdentity,
): boolean {
  if (
    input.domain !== null &&
    isOwnerDomain(input.domain, owner.domains)
  ) {
    return true;
  }

  const name = normalizeIdentityName(input.companyName ?? '');
  if (owner.names.some((ownerName) => namesOverlap(name, ownerName))) {
    return true;
  }

  return (input.emails ?? []).some((email) => {
    const at = email.lastIndexOf('@');
    return at >= 0 && isOwnerDomain(email.slice(at + 1), owner.domains);
  });
}
