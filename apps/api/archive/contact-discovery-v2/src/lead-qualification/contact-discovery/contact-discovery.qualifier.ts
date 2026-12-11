import type { CompanyQualifier, RunBudget } from '../lead-qualification.engine.js';
import {
  CONTACT_ATTRIBUTION_CONTRACT_VERSION,
  CONTACT_ADJUDICATION_PROMPT_VERSION,
  LEAD_QUALIFICATION_V2_1_POLICY_VERSION,
  LEAD_QUALIFICATION_V2_1_VERSION,
  UNKNOWN_VERIFICATION_PROMPT_VERSION,
} from '../lead-qualification.constants.js';
import type {
  ContactDiscoveryCompanyResult,
  ContactSource,
} from './contact-discovery-pipeline.types.js';
import type { ContactDiscoveryPipeline } from './contact-discovery-pipeline.js';
import { isFreeMailDomain } from './contact-discovery-pipeline.js';
import type {
  ContactAttribution,
  ContactConfidence,
  QualificationChecks,
  QualificationContext,
  QualificationDraft,
  SiteIdentity,
  SourceCompany,
} from '../lead-qualification.types.js';
import { RunWideError } from '../lead-qualification.types.js';
import {
  addAttributionStats,
  applyContactAttribution,
  emailDomainOf,
  emptyAttributionStats,
  type ContactAttributionStats,
} from './contact-attribution.js';
import type {
  AdjudicationBlock,
  AdjudicationEvidenceClass,
  AdjudicatedContact,
  ContactAdjudicator,
} from './contact-adjudicator.js';
import type {
  EvidencePageFetcher,
  UnknownVerification,
  UnknownVerifier,
} from './contact-discovery.unknown.js';
import type {
  WebsiteResolution,
  WebsiteResolver,
} from './contact-discovery.website.js';

const CONTACT_DISCOVERY_VERSION = LEAD_QUALIFICATION_V2_1_VERSION;
const CONTACT_DISCOVERY_POLICY = LEAD_QUALIFICATION_V2_1_POLICY_VERSION;

export type ContactDiscoveryQualifierOptions = {
  unknownVerifier?: UnknownVerifier;
  websiteResolver?: WebsiteResolver;
  pageFetcher?: EvidencePageFetcher;
  contactAdjudicator?: ContactAdjudicator;
};

function evidenceRef(
  source: ContactSource,
  kind: 'email' | 'phone' | 'address' | 'legal',
) {
  const raw = source.evidence;
  const quote =
    typeof raw === 'object' && raw !== null && 'quote' in raw
      ? (raw as { quote?: unknown }).quote
      : null;
  return {
    url: source.sourceUrl ?? '',
    kind,
    quote: typeof quote === 'string' ? quote : null,
    source:
      source.origin === 'stage04'
        ? ('stage04' as const)
        : source.origin === 'exa'
          ? ('search' as const)
          : ('http' as const),
    observedAt: new Date().toISOString(),
  };
}

function compactEmail(email: ContactDiscoveryCompanyResult['emails'][number]) {
  return {
    value: email.value,
    ownership: email.ownership,
    attribution: email.attribution ?? 'unknown',
    confidence: email.confidence ?? 'low',
    suitable: email.suitable ?? false,
    suitabilityReason: email.suitabilityReason ?? null,
    employeeName: email.employeeName,
    employeePosition: email.employeePosition,
    employeeAssociation: email.employeeAssociation,
    sources: email.sources.map((source) => ({
      origin: source.origin,
      method: source.method,
      sourceUrl: source.sourceUrl,
    })),
  };
}

function compactCompany(result: ContactDiscoveryCompanyResult) {
  return {
    domain: result.domain,
    companyName: result.companyName,
    targetCountry: result.targetCountry,
    targetCountryCode: result.targetCountryCode,
    retained: result.retained,
    exclusionReason: result.exclusionReason,
    emails: result.emails.map(compactEmail),
    phones: result.phones.map((phone) => ({
      normalized: phone.normalized,
      originalValues: phone.originalValues,
      countries: phone.countries,
      local: phone.local,
      reliableForeign: phone.reliableForeign,
      ambiguous: phone.ambiguous,
      sourceUrls: [
        ...new Set(
          phone.sources
            .map((source) => source.sourceUrl)
            .filter((url): url is string => url !== null),
        ),
      ],
    })),
    addresses: result.addresses.map((address) => ({
      value: address.value,
      structured: address.structured,
      sourceUrls: [
        ...new Set(
          address.sources
            .map((source) => source.sourceUrl)
            .filter((url): url is string => url !== null),
        ),
      ],
    })),
    registrationIdentifiers: result.registrationIdentifiers.map((registration) => ({
      value: registration.value,
      kind: registration.kind,
    })),
    removedContacts: result.removedContacts,
    targetAddressEvidence: result.targetAddressEvidence,
    targetTelephoneEvidence: result.targetTelephoneEvidence,
    foreignTelephoneEvidence: result.foreignTelephoneEvidence,
    diagnostics: {
      homepage: {
        url: result.diagnostics.homepage.url,
        status: result.diagnostics.homepage.status,
        error: result.diagnostics.homepage.error,
      },
      contactPages: result.diagnostics.contactPages.map((page) => ({
        url: page.url,
        status: page.status,
        error: page.error,
        failureKind: page.failureKind ?? null,
        attempts: page.attempts ?? 1,
        retried: page.retried ?? false,
      })),
      exa:
        result.diagnostics.exa === null
          ? null
          : {
              query: result.diagnostics.exa.query,
              resultCount: result.diagnostics.exa.results.length,
              attempts:
                result.diagnostics.exa.queries?.map((query) => ({
                  query: query.query,
                  resultCount: query.results.length,
                  pageCount: query.pages.length,
                  error: query.error,
                })) ?? null,
              pages: result.diagnostics.exa.pages.map((page) => ({
                url: page.url,
                status: page.status,
                error: page.error,
              })),
              error: result.diagnostics.exa.error,
            },
      fetches: result.diagnostics.fetches,
      searches: result.diagnostics.searches,
    },
  };
}

function minimalContactDiscovery(
  company: SourceCompany,
  targetCountry: string,
  targetCountryCode: string,
  retained: boolean,
): Record<string, unknown> {
  return {
    domain: company.domain,
    companyName: company.name,
    targetCountry,
    targetCountryCode,
    retained,
    exclusionReason: null,
    emails: [],
    phones: [],
    addresses: [],
    registrationIdentifiers: [],
    removedContacts: [],
    targetAddressEvidence: false,
    targetTelephoneEvidence: false,
    foreignTelephoneEvidence: false,
    diagnostics: {
      homepage: { url: null, status: null, error: null },
      contactPages: [],
      exa: null,
      fetches: 0,
      searches: 0,
    },
  };
}

function emptyChecks(): QualificationChecks {
  return {
    website: {
      status: 'NOT_EVALUATED',
      reason: null,
      evidence: [],
      detail: null,
      technicalFailure: false,
      finalUrl: null,
      https: false,
      certificateValid: false,
      httpStatus: null,
      redirects: 0,
      temporary: false,
      failureKind: null,
      bodyText: '',
    },
    activity: {
      status: 'NOT_EVALUATED',
      reason: null,
      evidence: [],
      detail: null,
      technicalFailure: false,
    },
    geography: {
      status: 'NOT_EVALUATED',
      reason: null,
      evidence: [],
      detail: null,
      technicalFailure: false,
      addressCountry: null,
      phoneCountries: [],
      localPresence: false,
      foreignPresence: false,
      conflict: false,
      discoveryAttempted: false,
    },
    relevance: {
      status: 'NOT_EVALUATED',
      reason: null,
      evidence: [],
      detail: null,
      technicalFailure: false,
      matchedOfferIds: [],
      aOffers: 0,
      bOffers: 0,
      targetMarketOffers: 0,
    },
    email: {
      status: 'NOT_EVALUATED',
      reason: null,
      evidence: [],
      detail: null,
      technicalFailure: false,
      addresses: [],
    },
    duplicate: {
      status: 'PASS',
      reason: null,
      evidence: [],
      detail: 'No duplicate identity detected in the run.',
      technicalFailure: false,
      canonicalCompanyKey: null,
      matchedOn: [],
    },
  };
}

function isOwnerDomain(
  domain: string,
  ownerDomains: readonly string[],
): boolean {
  if (domain.length === 0 || ownerDomains.length === 0) return false;
  const base = domain.toLowerCase().replace(/^www\./, '');

  return ownerDomains.some(
    (owner) => base === owner || base.endsWith(`.${owner}`),
  );
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

function evidenceUrls(company: SourceCompany): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];

  for (const value of [...company.sources, company.websiteUrl ?? '']) {
    const url = value.trim();
    if (!isHttpUrl(url) || seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }

  if (urls.length === 0 && company.domain.length > 0) {
    urls.push(`https://${company.domain}/`);
  }

  return urls;
}

function websiteCheckFor(
  result: ContactDiscoveryCompanyResult,
): QualificationChecks['website'] {
  const homepage = result.diagnostics.homepage;
  const reachable =
    homepage.status !== null && homepage.status >= 200 && homepage.status < 300;

  return {
    status: reachable ? 'PASS' : 'FAIL',
    reason: reachable ? null : 'WEBSITE_UNAVAILABLE',
    evidence: [],
    detail: reachable
      ? 'Company homepage reachable.'
      : 'Company homepage could not be loaded.',
    technicalFailure: false,
    finalUrl: homepage.url,
    https: homepage.url !== null && homepage.url.startsWith('https://'),
    certificateValid: false,
    httpStatus: homepage.status,
    redirects: 0,
    temporary: false,
    failureKind: reachable ? null : 'unreachable',
    bodyText: '',
  };
}

function relevanceFromVerification(
  verification: UnknownVerification,
  accepted: boolean,
): QualificationChecks['relevance'] {
  const evidence = verification.evidence.map((item) => ({
    url: item.sourceUrl,
    kind: 'relevance' as const,
    quote: item.quote,
    source: 'semantic' as const,
    observedAt: new Date().toISOString(),
  }));
  const reason =
    verification.verdict === 'irrelevant'
      ? ('IRRELEVANT_BUSINESS' as const)
      : verification.verdict === 'other'
        ? ('COUNTRY_MISMATCH' as const)
        : verification.verdict === 'technical'
          ? ('PROCESSING_FAILED' as const)
          : ('INSUFFICIENT_EVIDENCE' as const);

  return {
    status: accepted ? 'PASS' : 'FAIL',
    reason: accepted ? null : reason,
    evidence,
    detail:
      verification.detail ??
      `Research UNKNOWN verification: relevance=${verification.relevance}, market=${verification.market}.`,
    technicalFailure: verification.verdict === 'technical',
    matchedOfferIds: [],
    aOffers: 0,
    bOffers: 0,
    targetMarketOffers: verification.market === 'target' ? 1 : 0,
  };
}

function metadataFor(
  startedAt: Date,
  overrides: {
    fetches: number;
    searches: number;
    verification?: UnknownVerification | null;
    adjudications?: AdjudicatedContact[] | null;
    adjudicationCalls?: number;
    technicalFailure?: boolean;
    error?: string | null;
  },
) {
  const completedAt = new Date();
  const verification = overrides.verification ?? null;
  const adjudications = overrides.adjudications ?? null;
  const adjudicationCalls = overrides.adjudicationCalls ?? 0;

  return {
    algorithmVersion: CONTACT_DISCOVERY_VERSION,
    policyVersion: CONTACT_DISCOVERY_POLICY,
    promptVersion:
      adjudications !== null && adjudications.length > 0
        ? CONTACT_ADJUDICATION_PROMPT_VERSION
        : verification?.promptVersion ?? null,
    semanticModel: verification?.model ?? null,
    startedAt: startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
    fetches: overrides.fetches,
    searches: overrides.searches,
    llmCalls:
      (verification === null ? 0 : 1 + verification.retries) + adjudicationCalls,
    promptTokens: verification?.promptTokens ?? null,
    completionTokens: verification?.completionTokens ?? null,
    retries: verification?.retries ?? 0,
    limited: false,
    technicalFailure:
      overrides.technicalFailure ??
      (verification?.verdict === 'technical' ? true : false),
    error: overrides.error ?? null,
  };
}

function verificationRecord(
  verification: UnknownVerification,
  pages: Array<{ url: string; status: number | null }>,
): Record<string, unknown> {
  return {
    verdict: verification.verdict,
    relevance: verification.relevance,
    market: verification.market,
    evidence: verification.evidence,
    notes: verification.notes,
    detail: verification.detail,
    retries: verification.retries,
    model: verification.model,
    promptVersion: verification.promptVersion,
    pages,
  };
}

function validationRecord(
  siteIdentity: SiteIdentity,
  stats: ContactAttributionStats,
  adjudications: AdjudicatedContact[] | null,
): Record<string, unknown> {
  return {
    contractVersion: CONTACT_ATTRIBUTION_CONTRACT_VERSION,
    qualificationVersion: CONTACT_DISCOVERY_VERSION,
    validatedAt: new Date().toISOString(),
    siteIdentity,
    contacts: {
      extracted: stats.extracted,
      companyHigh: stats.companyHigh,
      companyMedium: stats.companyMedium,
      companyLow: stats.companyLow,
      partner: stats.partner,
      pageOperator: stats.pageOperator,
      otherCompany: stats.otherCompany,
      rejectedUnsuitable: stats.rejectedUnsuitable,
    },
    adjudication:
      adjudications === null
        ? null
        : adjudications.map((item) => ({
            id: item.id,
            attribution: item.attribution,
            confidence: item.confidence,
            role: item.role,
            promotedToHigh: item.promotedToHigh,
            reason: item.reason,
          })),
  };
}

function emptyResult(
  company: SourceCompany,
  targetCountry: string,
  targetCountryCode: string,
): ContactDiscoveryCompanyResult {
  return {
    domain: company.domain,
    companyName: company.name,
    targetCountry,
    targetCountryCode,
    retained: false,
    exclusionReason: 'MISSING_USABLE_COMPANY_EMAIL',
    emails: [],
    usableEmails: [],
    partnerEmails: [],
    uncertainEmails: [],
    phones: [],
    addresses: [],
    registrationIdentifiers: [],
    removedContacts: [],
    targetAddressEvidence: false,
    targetTelephoneEvidence: false,
    foreignTelephoneEvidence: false,
    diagnostics: {
      homepage: { url: null, status: null, candidates: [], error: null },
      contactPages: [],
      exa: null,
      fetches: 0,
      searches: 0,
    },
  };
}

function evidenceClassOf(
  email: ContactDiscoveryCompanyResult['emails'][number],
  source: ContactSource | undefined,
  company: SourceCompany,
  siteIdentity: SiteIdentity,
  officialDomain: string | null,
): AdjudicationEvidenceClass {
  const domain = emailDomainOf(email.value);
  const companyDomain = (officialDomain ?? '')
    .toLowerCase()
    .replace(/^www\./, '');
  const sourceHost = (() => {
    try {
      return new URL(source?.sourceUrl ?? '').hostname
        .toLowerCase()
        .replace(/^www\./, '');
    } catch {
      return null;
    }
  })();

  if (domain !== null && companyDomain.length > 0 && domain === companyDomain) {
    return 'company-domain';
  }
  if (sourceHost !== null && companyDomain.length > 0 && sourceHost === companyDomain) {
    return 'company-site-contact';
  }
  if (siteIdentity === 'third-party-profile' && domain !== sourceHost) {
    return 'catalog-company-card';
  }
  if (domain !== null && isFreeMailDomain(domain)) {
    return 'free-mail-company-context';
  }
  return 'related-domain';
}

function adjudicationBlocks(
  result: ContactDiscoveryCompanyResult,
  company: SourceCompany,
  siteIdentity: SiteIdentity,
  officialDomain: string | null,
  maxBlocks: number,
): AdjudicationBlock[] {
  const blocks: AdjudicationBlock[] = [];

  for (const [index, email] of result.emails.entries()) {
    if (blocks.length >= maxBlocks) break;
    if (email.attribution === 'company' && email.confidence === 'high') continue;
    if (
      email.attribution === 'page-operator' ||
      email.attribution === 'other-company'
    ) {
      continue;
    }

    const source = email.sources[0];
    if (source === undefined) continue;

    const evidence =
      typeof source.evidence === 'object' && source.evidence !== null
        ? (source.evidence as Record<string, unknown>)
        : {};
    const quote =
      typeof evidence.quote === 'string' ? evidence.quote : '';
    const context =
      typeof evidence.context === 'string' ? evidence.context : '';

    blocks.push({
      id: `c${index + 1}`,
      value: email.value,
      attribution: email.attribution ?? 'unknown',
      confidence: email.confidence ?? 'low',
      sourceUrl: source.sourceUrl,
      quote,
      context,
      evidenceClass: evidenceClassOf(
        email,
        source,
        company,
        siteIdentity,
        officialDomain,
      ),
    });
  }

  return blocks;
}

function applyAdjudication(
  result: ContactDiscoveryCompanyResult,
  adjudications: AdjudicatedContact[],
): void {
  const byId = new Map(adjudications.map((item) => [item.id, item]));

  for (const [index, email] of result.emails.entries()) {
    const item = byId.get(`c${index + 1}`);
    if (item === undefined) continue;

    email.attribution = item.attribution;
    email.confidence = item.confidence;
    if (item.role === 'unsuitable') {
      email.suitable = false;
      email.suitabilityReason = 'adjudicated_unsuitable';
    } else if (email.suitabilityReason !== 'unsuitable_mailbox') {
      email.suitable = true;
      email.suitabilityReason = null;
    }
  }

  result.usableEmails = result.emails.filter(
    (email) =>
      email.attribution === 'company' &&
      email.confidence === 'high' &&
      email.suitable !== false,
  );
  result.partnerEmails = result.emails.filter(
    (email) => email.attribution === 'partner',
  );
  result.uncertainEmails = result.emails.filter(
    (email) => !result.usableEmails.includes(email) && !result.partnerEmails.includes(email),
  );
  result.retained = result.usableEmails.length > 0;
  result.exclusionReason = result.retained
    ? null
    : 'MISSING_USABLE_COMPANY_EMAIL';
}

export class ContactDiscoveryQualifier implements CompanyQualifier {
  constructor(
    private readonly pipeline: ContactDiscoveryPipeline,
    private readonly options: ContactDiscoveryQualifierOptions = {},
  ) {}

  async qualify(
    company: SourceCompany,
    context: QualificationContext,
    budget: RunBudget,
  ): Promise<QualificationDraft> {
    const startedAt = new Date();
    const targetCode = context.study.targetCountryCode ?? '';
    const ownerDomains = context.study.ownerDomains;
    let working = company;
    let stats = emptyAttributionStats();
    let siteIdentity: SiteIdentity = 'unresolved';
    let site: WebsiteResolution | null = null;
    let officialDomain: string | null = null;
    const researchUrls = evidenceUrls(company);

    if (isOwnerDomain(working.domain, ownerDomains)) {
      if (working.proposedRelevance === 'UNKNOWN') {
        budget.usage.unknownSkipped += 1;
      }
      return this.ownCompanyDraft(working, context, startedAt);
    }

    // The Research URL is only a starting signal; the resolver establishes the
    // official identity independently and collects third-party evidence pages.
    if (this.options.websiteResolver !== undefined && working.name !== null) {
      try {
        site = await this.options.websiteResolver.resolve({
          name: working.name,
          country: working.country,
          targetCountry: context.study.targetCountry,
          website: working.websiteUrl ?? (working.domain ? `https://${working.domain}/` : null),
          evidenceUrls: working.sources,
        });
      } catch (error) {
        if (error instanceof RunWideError) throw error;
        site = null;
        siteIdentity = 'unresolved';
      }

      if (site !== null) {
        siteIdentity = site.identity;
        budget.usage.websiteQueries += site.queries ?? 0;
        budget.usage.websiteFetches += site.fetches ?? 0;

        if (site.identity === 'official' && site.officialDomain !== null) {
          officialDomain = site.officialDomain;
          working = {
            ...working,
            domain: site.officialDomain,
            registrableDomain: site.officialDomain,
            websiteUrl: working.websiteUrl ?? site.officialUrl,
          };
        } else {
          // A catalogue, partner or unverified page is not the company's official
          // domain; keeping it as one would attribute the page operator's
          // contacts to the subject company.
          officialDomain = null;
          working = {
            ...working,
            domain: '',
            registrableDomain: null,
            websiteUrl: null,
          };
        }
      } else {
        // Resolution failed: do not treat the Research host as the company's
        // official domain, but keep the pages as contact evidence.
        officialDomain = null;
        working = {
          ...working,
          domain: '',
          registrableDomain: null,
          websiteUrl: null,
        };
      }
    } else {
      officialDomain = working.domain.length > 0 ? working.domain : null;
    }

    if (isOwnerDomain(working.domain, ownerDomains)) {
      if (working.proposedRelevance === 'UNKNOWN') {
        budget.usage.unknownSkipped += 1;
      }
      return this.ownCompanyDraft(working, context, startedAt);
    }

    let verification: UnknownVerification | null = null;
    let verifiedPages: Array<{ url: string; status: number | null }> = [];
    let verificationFetches = 0;

    if (working.proposedRelevance === 'UNKNOWN') {
      const urls = [
        ...(site?.sourceUrls ?? []),
        ...evidenceUrls(working),
      ].filter((value, index, all) => all.indexOf(value) === index);

      const fetched = this.options.pageFetcher
        ? await this.options.pageFetcher.fetch(urls, 3)
        : { pages: [], attempts: 0 };
      verificationFetches = fetched.attempts;
      budget.usage.fetches += fetched.attempts;
      verifiedPages = fetched.pages.map((page) => ({
        url: page.url,
        status: page.status,
      }));
      const readable = fetched.pages.filter((page) => page.text.length > 0);

      if (readable.length === 0 || this.options.unknownVerifier === undefined) {
        budget.usage.unknownSkipped += 1;
        return this.rejectedDraft(working, {
          context,
          startedAt,
          reason: 'INSUFFICIENT_EVIDENCE',
          detail:
            readable.length === 0
              ? 'No readable evidence page was available for the UNKNOWN candidate.'
              : 'The UNKNOWN verification is not configured.',
          verification: null,
          pages: verifiedPages,
          fetches: verificationFetches,
          searches: 0,
        });
      }

      budget.usage.unknownEvaluations += 1;
      verification = await this.options.unknownVerifier.verify(
        {
          productName: context.study.productName,
          productDescription: context.study.productDescription,
          commercialContext: context.study.commercialContext,
          targetCountry: context.study.targetCountry,
          company: working,
          pages: readable.map((page) => ({ url: page.url, text: page.text })),
        },
        budget,
      );

      if (verification.verdict !== 'accepted') {
        return this.rejectedDraft(working, {
          context,
          startedAt,
          reason:
            verification.verdict === 'irrelevant'
              ? 'IRRELEVANT_BUSINESS'
              : verification.verdict === 'other'
                ? 'COUNTRY_MISMATCH'
                : verification.verdict === 'technical'
                  ? 'PROCESSING_FAILED'
                  : 'INSUFFICIENT_EVIDENCE',
          detail:
            verification.detail ??
            `UNKNOWN verification: relevance=${verification.relevance}, market=${verification.market}.`,
          verification,
          pages: verifiedPages,
          fetches: verificationFetches,
          searches: 0,
          technicalFailure: verification.verdict === 'technical',
        });
      }
    }

    const contactUrls = [
      ...(site?.sourceUrls ?? []),
      ...researchUrls,
      ...(officialDomain !== null ? [`https://${officialDomain}/`] : []),
    ].filter(
      (value, index, all) =>
        isHttpUrl(value) && all.indexOf(value) === index,
    );

    let result: ContactDiscoveryCompanyResult;
    let technicalFailure = false;
    let technicalError: string | null = null;
    let adjudications: AdjudicatedContact[] = [];

    try {
      result =
        (site === null || site.identity === 'official') &&
        officialDomain !== null
          ? await this.pipeline.collect(
              working,
              context.study.targetCountry,
              targetCode,
            )
          : contactUrls.length > 0
            ? await this.pipeline.collectFromUrls(
                working,
                contactUrls.slice(0, 4),
                context.study.targetCountry,
                targetCode,
              )
            : emptyResult(working, context.study.targetCountry, targetCode);

      stats = applyContactAttribution(
        result,
        working,
        siteIdentity,
        officialDomain,
      );
      addAttributionStats(budget.usage, stats);

      const blocks = adjudicationBlocks(
        result,
        working,
        siteIdentity,
        officialDomain,
        context.limits.adjudicationMaxBlocks,
      );

      if (blocks.length > 0 && this.options.contactAdjudicator !== undefined) {
        adjudications = await this.options.contactAdjudicator.adjudicate(
          {
            companyName: working.name ?? '',
            companyDomain: working.domain,
            companyCountry: working.country,
            targetCountry: context.study.targetCountry,
            siteIdentity,
            blocks,
          },
          budget,
        );
        if (adjudications.length > 0) {
          applyAdjudication(result, adjudications);
        }
      }
    } catch (error) {
      if (error instanceof RunWideError) throw error;

      technicalFailure = true;
      technicalError =
        error instanceof Error ? error.message : 'Contact discovery failed.';
      result = emptyResult(working, context.study.targetCountry, targetCode);
    }

    budget.usage.fetches += result.diagnostics.fetches;
    budget.usage.searches += result.diagnostics.searches;

    const usable = result.usableEmails.length > 0;

    if (usable) {
      return this.acceptedDraft(
        working,
        result,
        verification,
        verifiedPages,
        siteIdentity,
        stats,
        adjudications,
        startedAt,
        technicalFailure,
        technicalError,
        null,
      );
    }

    return this.acceptedDraft(
      working,
      result,
      verification,
      verifiedPages,
      siteIdentity,
      stats,
      adjudications,
      startedAt,
      technicalFailure,
      technicalError,
      technicalFailure ? ['CONTACT_DISCOVERY_FAILED'] : ['NO_USABLE_EMAIL'],
    );
  }

  private ownCompanyDraft(
    company: SourceCompany,
    context: QualificationContext,
    startedAt: Date,
  ): QualificationDraft {
    return {
      decision: 'EXCLUDED',
      primaryExclusionReason: 'OWN_COMPANY',
      exclusionReasons: ['OWN_COMPANY'],
      checks: emptyChecks(),
      contacts: { emails: [], phones: [] },
      evidenceSources: [],
      metadata: {
        ...metadataFor(startedAt, { fetches: 0, searches: 0 }),
        promptVersion: null,
        semanticModel: null,
        technicalFailure: false,
        error: null,
        contactDiscovery: {
          ...minimalContactDiscovery(
            company,
            context.study.targetCountry,
            context.study.targetCountryCode ?? '',
            false,
          ),
          validation: validationRecord('unresolved', emptyAttributionStats(), null),
        },
      },
      resolvedDomain: company.domain.length > 0 ? company.domain : null,
    };
  }

  private rejectedDraft(
    company: SourceCompany,
    input: {
      context: QualificationContext;
      startedAt: Date;
      reason: QualificationDraft['primaryExclusionReason'];
      detail: string;
      verification: UnknownVerification | null;
      pages: Array<{ url: string; status: number | null }>;
      fetches: number;
      searches: number;
      technicalFailure?: boolean;
    },
  ): QualificationDraft {
    const checks = emptyChecks();
    const verification = input.verification;

    if (verification !== null) {
      checks.relevance = relevanceFromVerification(verification, false);
    } else {
      checks.relevance = {
        ...checks.relevance,
        status: 'UNKNOWN',
        reason: input.reason,
        detail: input.detail,
        technicalFailure: input.technicalFailure === true,
      };
    }

    return {
      decision: 'EXCLUDED',
      primaryExclusionReason: input.reason,
      exclusionReasons: input.reason === null ? [] : [input.reason],
      checks,
      contacts: { emails: [], phones: [] },
      evidenceSources:
        verification?.evidence.map((item) => ({
          url: item.sourceUrl,
          kind: 'relevance' as const,
          quote: item.quote,
          source: 'semantic' as const,
          observedAt: new Date().toISOString(),
        })) ?? [],
      metadata: {
        ...metadataFor(input.startedAt, {
          fetches: input.fetches,
          searches: input.searches,
          verification,
          technicalFailure: input.technicalFailure,
          error: input.technicalFailure ? input.detail : null,
        }),
        contactDiscovery: {
          ...minimalContactDiscovery(
            company,
            input.context.study.targetCountry,
            input.context.study.targetCountryCode ?? '',
            false,
          ),
          validation: validationRecord('unresolved', emptyAttributionStats(), null),
        },
        unknownVerification:
          verification === null
            ? { verdict: 'skipped', detail: input.detail, pages: input.pages }
            : verificationRecord(verification, input.pages),
      },
      resolvedDomain: company.domain.length > 0 ? company.domain : null,
    };
  }

  private acceptedDraft(
    company: SourceCompany,
    result: ContactDiscoveryCompanyResult,
    verification: UnknownVerification | null,
    pages: Array<{ url: string; status: number | null }>,
    siteIdentity: SiteIdentity,
    stats: ContactAttributionStats,
    adjudications: AdjudicatedContact[],
    startedAt: Date,
    technicalFailure: boolean,
    technicalError: string | null,
    communicationBlockers: string[] | null,
  ): QualificationDraft {
    const checks = emptyChecks();
    checks.website = websiteCheckFor(result);
    checks.email = {
      ...checks.email,
      status: result.usableEmails.length > 0 ? 'PASS' : 'FAIL',
      reason: result.usableEmails.length > 0 ? null : 'EMAIL_NOT_FOUND',
      detail:
        result.usableEmails.length > 0
          ? 'Source-backed, attributed public business email found.'
          : 'No usable, attributed company email was found.',
      addresses: result.usableEmails.map((email) => ({
        value: email.value,
        role: null,
        sourceUrl: email.sources[0]?.sourceUrl ?? null,
        discoveredBy: 'contact-page' as const,
      })),
    };
    checks.geography = {
      ...checks.geography,
      discoveryAttempted: true,
      phoneCountries: result.phones.flatMap((phone) => phone.countries),
      localPresence: result.targetTelephoneEvidence,
      foreignPresence: result.foreignTelephoneEvidence,
      detail: 'Geographic evidence is recorded but is not a v2.1 exclusion ground.',
    };
    checks.relevance =
      verification !== null
        ? relevanceFromVerification(verification, true)
        : {
            ...checks.relevance,
            status: 'NOT_EVALUATED',
            detail: 'Accepted from the Research classification.',
          };

    const emails = result.usableEmails.map((email) => ({
      value: email.value,
      role: null,
      sourceUrl: email.sources[0]?.sourceUrl ?? null,
      discoveredBy: 'contact-page' as const,
    }));
    const phones = result.phones.map((phone) => ({
      value: phone.originalValues[0] ?? phone.normalized,
      normalised: phone.normalized,
      role: null,
      sourceUrl: phone.sources[0]?.sourceUrl ?? null,
      discoveredBy: 'contact-page' as const,
    }));

    const contactDiscovery = {
      ...compactCompany(result),
      validation: validationRecord(siteIdentity, stats, adjudications),
      communicationBlockers: communicationBlockers ?? [],
    };

    return {
      decision: 'ACCEPTED',
      primaryExclusionReason: null,
      exclusionReasons: [],
      checks,
      contacts: { emails, phones },
      evidenceSources: [
        ...result.usableEmails.flatMap((email) =>
          email.sources.map((source) => evidenceRef(source, 'email')),
        ),
        ...result.phones.flatMap((phone) =>
          phone.sources.map((source) => evidenceRef(source, 'phone')),
        ),
        ...result.addresses.flatMap((address) =>
          address.sources.map((source) => evidenceRef(source, 'address')),
        ),
      ],
      metadata: {
        ...metadataFor(startedAt, {
          fetches: result.diagnostics.fetches,
          searches: result.diagnostics.searches,
          verification,
          adjudications,
          adjudicationCalls: adjudications.length,
          technicalFailure,
          error: technicalError,
        }),
        contactDiscovery,
        ...(verification === null
          ? {}
          : { unknownVerification: verificationRecord(verification, pages) }),
      },
      resolvedDomain:
        company.domain.length > 0 ? company.domain : company.key,
    };
  }
}

export { CONTACT_DISCOVERY_POLICY, CONTACT_DISCOVERY_VERSION };
