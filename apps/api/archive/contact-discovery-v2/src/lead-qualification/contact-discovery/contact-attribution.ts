import type {
  ContactAttribution,
  ContactConfidence,
  SiteIdentity,
  SourceCompany,
} from '../lead-qualification.types.js';
import type {
  ClassifiedEmail,
  ContactDiscoveryCompanyResult,
  ContactSource,
} from './contact-discovery-pipeline.types.js';
import { isFreeMailDomain } from './contact-discovery-pipeline.js';

const UNSUITABLE_LOCALS = new Set([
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
  'notifications',
  'notify',
]);

/**
 * A published address whose local part is a common role with its first letter
 * missing is a source typo, not a mailbox to send to. The address is kept in the
 * evidence but is never considered suitable; it is not "corrected".
 */
const TRUNCATED_ROLE_LOCALS = new Set([
  'nfo',
  'ales',
  'ontact',
  'ontacts',
  'ail',
  'ostmaster',
  'ebmaster',
  'ecurity',
  'rivacy',
  'oreply',
]);

const CONTACT_CONTEXT =
  /\b(?:e-?mail|e-?pasts?|epasts?|mail|contact|contacts|kontakt\w*|susisiek\w*|ra[sš]yk\w*|telefon\w*|phone|tel\.?)\b/i;
const PARTNER_PATH =
  /(?:partner|distributor|dealer|reseller|representative|atstov|filial|branch|where-to-buy|agent|import)/i;

export type ContactAttributionStats = {
  extracted: number;
  companyHigh: number;
  companyMedium: number;
  companyLow: number;
  partner: number;
  pageOperator: number;
  otherCompany: number;
  rejectedUnsuitable: number;
};

export function emptyAttributionStats(): ContactAttributionStats {
  return {
    extracted: 0,
    companyHigh: 0,
    companyMedium: 0,
    companyLow: 0,
    partner: 0,
    pageOperator: 0,
    otherCompany: 0,
    rejectedUnsuitable: 0,
  };
}

function hostOf(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || value.trim().length === 0) return null;

  try {
    const url = new URL(
      /^https?:\/\//i.test(value) ? value : `https://${value}`,
    );
    return url.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  } catch {
    return null;
  }
}

export function emailDomainOf(value: string): string | null {
  const at = value.lastIndexOf('@');
  if (at < 0) return null;
  const domain = value
    .slice(at + 1)
    .trim()
    .toLowerCase()
    .replace(/^www\./, '');
  return domain.includes('.') ? domain : null;
}

/**
 * Decodes percent-encoded artefacts once and validates the result. It never
 * guesses a missing character or repairs a suspicious local part.
 */
export function normalisePublishedEmail(value: string): string | null {
  let decoded = value.trim();

  if (decoded.includes('%')) {
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      return null;
    }
  }

  decoded = decoded.trim().toLowerCase();

  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(decoded) ? decoded : null;
}

export function isSuitableCommercialMailbox(value: string): boolean {
  const local = (value.split('@')[0] ?? '').toLowerCase();

  if (local.length === 0) return false;
  if (UNSUITABLE_LOCALS.has(local)) return false;
  if (TRUNCATED_ROLE_LOCALS.has(local)) return false;
  if (/^(abuse|postmaster|hostmaster|webmaster|security|privacy|no-?reply|do-?not-?reply|bounce|mailer-daemon)[._-]/.test(local)) {
    return false;
  }
  return true;
}

function companyTokens(company: SourceCompany): string[] {
  const values = [company.name, company.legalName, company.domain.split('.')[0]]
    .filter((value): value is string => typeof value === 'string')
    .flatMap((value) => value.toLowerCase().split(/[^a-z0-9]+/))
    .map((value) => value.trim())
    .filter((value) => value.length >= 3);

  return [...new Set(values)];
}

function stringEvidence(source: ContactSource): string {
  const evidence =
    typeof source.evidence === 'object' && source.evidence !== null
      ? (source.evidence as Record<string, unknown>)
      : {};
  return [evidence.quote, evidence.context, evidence.jsonPath]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase();
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function mentionsCompany(source: ContactSource, company: SourceCompany): boolean {
  const text = fold(stringEvidence(source));
  const names = [company.name, company.legalName]
    .filter((value): value is string => typeof value === 'string')
    .map(fold)
    .filter((value) => value.length >= 4);

  if (names.some((name) => text.includes(name))) return true;

  const domainLabel = fold(company.domain.split('.')[0] ?? '');
  return domainLabel.length >= 4 && text.includes(domainLabel);
}

function mentionsContact(source: ContactSource): boolean {
  return CONTACT_CONTEXT.test(stringEvidence(source));
}

type SourceAttribution = {
  attribution: ContactAttribution;
  confidence: ContactConfidence;
  pageOperator: boolean;
};

function classifySource(
  source: ContactSource,
  emailDomain: string,
  emailLocal: string,
  company: SourceCompany,
  siteIdentity: SiteIdentity,
  officialDomain: string | null,
): SourceAttribution {
  const sourceHost = hostOf(source.sourceUrl);
  const companyDomain = (officialDomain ?? '')
    .toLowerCase()
    .replace(/^www\./, '');
  const onCompanyHost =
    companyDomain.length > 0 &&
    sourceHost !== null &&
    (sourceHost === companyDomain || sourceHost.endsWith(`.${companyDomain}`));
  const path = (() => {
    try {
      return new URL(source.sourceUrl ?? '').pathname;
    } catch {
      return '';
    }
  })();

  const contextCompany = mentionsCompany(source, company);
  const contextContact = mentionsContact(source);
  const brandLocal = companyTokens(company).some(
    (token) =>
      token.length >= 3 &&
      emailLocal.includes(token.replace(/[^a-z0-9]/g, '')),
  );

  // A third-party page's own address belongs to the page operator.
  if (
    sourceHost !== null &&
    emailDomain === sourceHost &&
    !onCompanyHost &&
    siteIdentity !== 'official'
  ) {
    return { attribution: 'page-operator', confidence: 'high', pageOperator: true };
  }

  if (companyDomain.length > 0 && emailDomain === companyDomain) {
    return { attribution: 'company', confidence: 'high', pageOperator: false };
  }

  if (onCompanyHost) {
    if (isFreeMailDomain(emailDomain)) {
      return {
        attribution: 'company',
        confidence: contextCompany || contextContact ? 'high' : 'medium',
        pageOperator: false,
      };
    }

    if (PARTNER_PATH.test(path)) {
      return { attribution: 'partner', confidence: 'medium', pageOperator: false };
    }

    if (brandLocal || contextCompany) {
      return {
        attribution: 'company',
        confidence: brandLocal ? 'medium' : 'low',
        pageOperator: false,
      };
    }

    return { attribution: 'other-company', confidence: 'medium', pageOperator: false };
  }

  // Third-party source: the company's own domain is strong; a free-mail or a
  // related domain needs specific contextual evidence.
  if (isFreeMailDomain(emailDomain)) {
    return {
      attribution: contextCompany ? 'company' : 'unknown',
      confidence: contextCompany && contextContact ? 'medium' : 'low',
      pageOperator: false,
    };
  }

  if (contextCompany && contextContact) {
    return { attribution: 'company', confidence: 'medium', pageOperator: false };
  }

  if (PARTNER_PATH.test(path)) {
    return { attribution: 'partner', confidence: 'low', pageOperator: false };
  }

  return { attribution: 'other-company', confidence: 'low', pageOperator: false };
}

function bestAttribution(
  email: ClassifiedEmail,
  company: SourceCompany,
  siteIdentity: SiteIdentity,
  officialDomain: string | null,
): { attribution: ContactAttribution; confidence: ContactConfidence; sources: ContactSource[] } {
  const domain = emailDomainOf(email.value);
  const local = (email.value.split('@')[0] ?? '').toLowerCase();
  const sources = email.sources;

  if (domain === null || sources.length === 0) {
    return { attribution: 'unknown', confidence: 'low', sources };
  }

  let best: { attribution: ContactAttribution; confidence: ContactConfidence } = {
    attribution: 'unknown',
    confidence: 'low',
  };

  for (const source of sources) {
    const classified = classifySource(
      source,
      domain,
      local,
      company,
      siteIdentity,
      officialDomain,
    );
    const rank = { high: 3, medium: 2, low: 1 } as const;

    if (
      (classified.attribution === 'company' &&
        rank[classified.confidence] > rank[best.confidence]) ||
      (best.attribution !== 'company' && classified.attribution === 'company') ||
      (best.attribution === 'unknown' && classified.attribution !== 'unknown')
    ) {
      best = {
        attribution: classified.attribution,
        confidence: classified.confidence,
      };
    }

    // Page-operator is a hard negative and wins over a company guess.
    if (classified.pageOperator) {
      return { ...classified, sources };
    }
  }

  return { ...best, sources };
}

export type ContactAttributionOptions = {
  /** Evidence class that may be promoted to high by the adjudicator. */
  promotionAllowed?: boolean;
};

/**
 * Replaces the ownership of every extracted address with evidence-based
 * attribution. `usable` is reserved for company HIGH suitable addresses; all
 * other company addresses become `uncertain`, partners remain `partner`.
 */
export function applyContactAttribution(
  result: ContactDiscoveryCompanyResult,
  company: SourceCompany,
  siteIdentity: SiteIdentity,
  officialDomain: string | null = company.domain.length > 0
    ? company.domain
    : null,
): ContactAttributionStats {
  const stats = emptyAttributionStats();
  const byValue = new Map<string, ClassifiedEmail>();

  for (const email of result.emails) {
    stats.extracted += 1;
    const value = normalisePublishedEmail(email.value);

    if (value === null) {
      stats.rejectedUnsuitable += 1;
      continue;
    }

    const existing = byValue.get(value);

    if (existing !== undefined) {
      for (const source of email.sources) {
        if (!existing.sources.includes(source)) existing.sources.push(source);
      }
      continue;
    }

    byValue.set(value, { ...email, value, sources: [...email.sources] });
  }

  const emails: ClassifiedEmail[] = [];

  for (const email of byValue.values()) {
    const { attribution, confidence, sources } = bestAttribution(
      email,
      company,
      siteIdentity,
      officialDomain,
    );
    const suitable = isSuitableCommercialMailbox(email.value);

    if (!suitable) stats.rejectedUnsuitable += 1;

    if (attribution === 'company') {
      if (confidence === 'high') stats.companyHigh += 1;
      else if (confidence === 'medium') stats.companyMedium += 1;
      else stats.companyLow += 1;
    } else if (attribution === 'partner') {
      stats.partner += 1;
    } else if (attribution === 'page-operator') {
      stats.pageOperator += 1;
    } else if (attribution === 'other-company') {
      stats.otherCompany += 1;
    }

    const usable = attribution === 'company' && confidence === 'high' && suitable;

    emails.push({
      ...email,
      sources,
      attribution,
      confidence,
      suitable,
      suitabilityReason: suitable ? null : 'unsuitable_mailbox',
      ownership: usable ? 'usable' : attribution === 'partner' ? 'partner' : 'uncertain',
    });
  }

  emails.sort((left, right) => left.value.localeCompare(right.value));

  result.emails = emails;
  result.usableEmails = emails.filter((email) => email.ownership === 'usable');
  result.partnerEmails = emails.filter((email) => email.ownership === 'partner');
  result.uncertainEmails = emails.filter((email) => email.ownership === 'uncertain');
  result.retained = result.usableEmails.length > 0;
  result.exclusionReason = result.retained
    ? null
    : 'MISSING_USABLE_COMPANY_EMAIL';

  return stats;
}

export function addAttributionStats(
  usage: {
    contactsExtracted: number;
    contactsCompanyHigh: number;
    contactsCompanyMedium: number;
    contactsCompanyLow: number;
    contactsPartner: number;
    contactsPageOperator: number;
    contactsOtherCompany: number;
    contactsRejectedUnsuitable: number;
  },
  stats: ContactAttributionStats,
): void {
  usage.contactsExtracted += stats.extracted;
  usage.contactsCompanyHigh += stats.companyHigh;
  usage.contactsCompanyMedium += stats.companyMedium;
  usage.contactsCompanyLow += stats.companyLow;
  usage.contactsPartner += stats.partner;
  usage.contactsPageOperator += stats.pageOperator;
  usage.contactsOtherCompany += stats.otherCompany;
  usage.contactsRejectedUnsuitable += stats.rejectedUnsuitable;
}
