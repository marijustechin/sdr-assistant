import { describe, expect, it } from 'vitest';

import { RunBudget } from '../../src/modules/lead-qualification/lead-qualification.engine.js';
import { DEFAULT_LEAD_QUALIFICATION_LIMITS } from '../../src/modules/lead-qualification/lead-qualification.constants.js';
import { ContactDiscoveryQualifier } from '../../src/modules/lead-qualification/contact-discovery/contact-discovery.qualifier.js';
import type { ContactDiscoveryPipeline } from '../../src/modules/lead-qualification/contact-discovery/contact-discovery-pipeline.js';
import type { ContactDiscoveryCompanyResult } from '../../src/modules/lead-qualification/contact-discovery/contact-discovery-pipeline.types.js';
import type {
  EvidencePageFetcher,
  UnknownVerification,
  UnknownVerifier,
} from '../../src/modules/lead-qualification/contact-discovery/contact-discovery.unknown.js';
import type { WebsiteResolver } from '../../src/modules/lead-qualification/contact-discovery/contact-discovery.website.js';
import type {
  QualificationContext,
  SourceCompany,
  SourceStudy,
} from '../../src/modules/lead-qualification/lead-qualification.types.js';

function company(overrides: Partial<SourceCompany> = {}): SourceCompany {
  return {
    sourceIndex: 0,
    key: 'alpha.lv',
    domain: 'alpha.lv',
    registrableDomain: 'alpha.lv',
    name: 'Alpha SIA',
    legalName: null,
    code: null,
    vat: null,
    address: null,
    city: null,
    country: 'Latvia',
    emails: [],
    phones: [],
    sources: ['https://alpha.lv/kontakti'],
    offers: [],
    profileHash: 'hash',
    proposedRelevance: 'PRODUCT_CATEGORY',
    websiteUrl: null,
    ...overrides,
  };
}

function study(overrides: Partial<SourceStudy> = {}): SourceStudy {
  return {
    id: 'research-1',
    targetCountry: 'Latvia',
    targetCountryCode: 'LV',
    productName: 'Thermo Abachi Cladding',
    productDescription: 'Thermally modified Abachi cladding.',
    commercialContext: 'Wooden cladding for sauna interiors.',
    ownerDomains: [],
    resultSchemaVersion: 2,
    companies: [],
    invalidProfiles: [],
    skippedProfiles: 0,
    rawCompanyCount: 1,
    inputFingerprint: 'fingerprint',
    ...overrides,
  };
}

function context(overrides: Partial<SourceStudy> = {}): QualificationContext {
  return {
    study: study(overrides),
    limits: DEFAULT_LEAD_QUALIFICATION_LIMITS,
    startedAt: new Date(),
  };
}

function usableEmail(value = 'info@alpha.lv') {
  return {
    value,
    ownership: 'usable' as const,
    employeeName: null,
    employeePosition: null,
    employeeAssociation: 'unknown' as const,
    sources: [
      {
        origin: 'homepage' as const,
        method: 'visible_text',
        sourceUrl: 'https://alpha.lv/kontakti',
        evidence: {},
      },
    ],
  };
}

function companyResult(
  overrides: Partial<ContactDiscoveryCompanyResult> = {},
): ContactDiscoveryCompanyResult {
  const email = usableEmail();

  return {
    domain: 'alpha.lv',
    companyName: 'Alpha SIA',
    targetCountry: 'Latvia',
    targetCountryCode: 'LV',
    retained: true,
    exclusionReason: null,
    emails: [email],
    usableEmails: [email],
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
      homepage: {
        url: 'https://alpha.lv/',
        status: 200,
        candidates: [],
        error: null,
      },
      contactPages: [],
      exa: null,
      fetches: 1,
      searches: 0,
    },
    ...overrides,
  };
}

function pipeline(
  result: ContactDiscoveryCompanyResult,
): ContactDiscoveryPipeline {
  return {
    collect: async () => result,
    collectFromUrls: async () => result,
  } as unknown as ContactDiscoveryPipeline;
}

function verification(
  overrides: Partial<UnknownVerification> = {},
): UnknownVerification {
  return {
    verdict: 'accepted',
    relevance: 'relevant',
    market: 'target',
    evidence: [
      {
        quote: 'Alpha sells cladding in Latvia',
        sourceUrl: 'https://alpha.lv/kontakti',
        supports: 'relevance',
      },
    ],
    notes: null,
    detail: null,
    retries: 0,
    promptTokens: 10,
    completionTokens: 5,
    model: 'deepseek-flash',
    promptVersion: 'unknown-verification-v1',
    ...overrides,
  };
}

function verifier(result: UnknownVerification): UnknownVerifier {
  return { verify: async () => result };
}

function pageFetcher(): EvidencePageFetcher {
  return {
    fetch: async () => ({
      pages: [
        {
          url: 'https://alpha.lv/kontakti',
          status: 200,
          text: 'Alpha sells cladding in Latvia',
        },
      ],
      attempts: 1,
    }),
  };
}

describe('SDR-016 V2 qualification decisions', () => {
  it('excludes the assigned sender domain with OWN_COMPANY before any fetch', async () => {
    let collected = 0;
    const qualifier = new ContactDiscoveryQualifier(
      {
        collect: async () => {
          collected += 1;
          return companyResult();
        },
      } as unknown as ContactDiscoveryPipeline,
    );
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(
      company(),
      context({ ownerDomains: ['alpha.lv'] }),
      budget,
    );

    expect(draft.decision).toBe('EXCLUDED');
    expect(draft.primaryExclusionReason).toBe('OWN_COMPANY');
    expect(collected).toBe(0);
  });

  it('accepts a category candidate with a usable email and reports contact discovery', async () => {
    const qualifier = new ContactDiscoveryQualifier(pipeline(companyResult()));
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(company(), context(), budget);

    expect(draft.decision).toBe('ACCEPTED');
    expect(draft.primaryExclusionReason).toBeNull();
    expect(draft.resolvedDomain).toBe('alpha.lv');
    expect(draft.metadata.contactDiscovery).toBeTruthy();
    expect(draft.contacts.emails.map((email) => email.value)).toEqual([
      'info@alpha.lv',
    ]);
  });

  it('keeps commercial fit when contact discovery throws', async () => {
    const failing = {
      collect: async () => {
        throw new Error('contact discovery outage');
      },
      collectFromUrls: async () => {
        throw new Error('contact discovery outage');
      },
    } as unknown as ContactDiscoveryPipeline;
    const qualifier = new ContactDiscoveryQualifier(failing);
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(company(), context(), budget);

    expect(draft.decision).toBe('ACCEPTED');
    expect(draft.primaryExclusionReason).toBeNull();
    expect(draft.contacts.emails).toEqual([]);
    expect(draft.metadata.technicalFailure).toBe(true);
  });

  it('does not treat a catalogue operator address as the company contact', async () => {
    const operatorEmail = {
      value: 'info@catalog.example',
      ownership: 'usable' as const,
      employeeName: null,
      employeePosition: null,
      employeeAssociation: 'unknown' as const,
      sources: [
        {
          origin: 'contact_page' as const,
          method: 'visible_text',
          sourceUrl: 'https://catalog.example/company/acme',
          evidence: {
            quote: 'info@catalog.example',
            context: 'Acme Example catalogue card',
          },
        },
      ],
    };
    const resolver: WebsiteResolver = {
      resolve: async () => ({
        identity: 'third-party-profile',
        officialDomain: null,
        officialUrl: null,
        sourceUrls: ['https://catalog.example/company/acme'],
        fetches: 1,
      }),
    };
    const qualifier = new ContactDiscoveryQualifier(
      pipeline(
        companyResult({
          domain: 'catalog.example',
          emails: [operatorEmail],
          usableEmails: [operatorEmail],
        }),
      ),
      { websiteResolver: resolver },
    );
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(
      company({
        domain: 'catalog.example',
        registrableDomain: 'catalog.example',
        websiteUrl: 'https://catalog.example/company/acme',
        sources: ['https://catalog.example/company/acme'],
      }),
      context(),
      budget,
    );

    expect(draft.decision).toBe('ACCEPTED');
    expect(draft.contacts.emails).toEqual([]);
    const contact = draft.metadata.contactDiscovery as {
      emails: Array<{ attribution: string; ownership: string }>;
    };
    expect(contact.emails[0]?.attribution).toBe('page-operator');
    expect(contact.emails[0]?.ownership).not.toBe('usable');
  });

  it('does not exclude for foreign telephone evidence alone', async () => {
    const qualifier = new ContactDiscoveryQualifier(
      pipeline(companyResult({ foreignTelephoneEvidence: true })),
    );
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(company(), context(), budget);

    expect(draft.decision).toBe('ACCEPTED');
  });

  it('keeps a category candidate commercially qualified when no email exists', async () => {
    const qualifier = new ContactDiscoveryQualifier(
      pipeline(companyResult({ emails: [], usableEmails: [] })),
    );
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(company(), context(), budget);

    expect(draft.decision).toBe('ACCEPTED');
    expect(draft.primaryExclusionReason).toBeNull();
    expect(draft.contacts.emails).toEqual([]);
    expect(draft.metadata.contactDiscovery).toBeTruthy();
  });

  it('keeps a category candidate commercially qualified when the site cannot be loaded', async () => {
    const qualifier = new ContactDiscoveryQualifier(
      pipeline(
        companyResult({
          emails: [],
          usableEmails: [],
          diagnostics: {
            homepage: { url: 'https://alpha.lv/', status: null, candidates: [], error: 'timeout' },
            contactPages: [],
            exa: null,
            fetches: 1,
            searches: 0,
          },
        }),
      ),
    );
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(company(), context(), budget);

    expect(draft.decision).toBe('ACCEPTED');
    expect(draft.primaryExclusionReason).toBeNull();
    expect(draft.contacts.emails).toEqual([]);
  });

  it('keeps a category candidate commercially qualified when no website exists', async () => {
    const qualifier = new ContactDiscoveryQualifier(pipeline(companyResult()));
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(
      company({
        domain: '',
        registrableDomain: null,
        websiteUrl: null,
        sources: [],
      }),
      context(),
      budget,
    );

    expect(draft.decision).toBe('ACCEPTED');
    expect(draft.primaryExclusionReason).toBeNull();
    expect(draft.contacts.emails).toEqual([]);
  });

  it('skips the UNKNOWN LLM call when no evidence page is readable', async () => {
    const qualifier = new ContactDiscoveryQualifier(pipeline(companyResult()), {
      unknownVerifier: verifier(verification()),
      pageFetcher: {
        fetch: async () => ({ pages: [], attempts: 0 }),
      },
    });
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(
      company({ proposedRelevance: 'UNKNOWN' }),
      context(),
      budget,
    );

    expect(draft.primaryExclusionReason).toBe('INSUFFICIENT_EVIDENCE');
    expect(budget.usage.unknownSkipped).toBe(1);
    expect(budget.usage.unknownEvaluations).toBe(0);
    expect(budget.usage.llmCalls).toBe(0);
  });

  it('rejects an UNKNOWN candidate when verification says it is irrelevant', async () => {
    let collected = 0;
    const qualifier = new ContactDiscoveryQualifier(
      {
        collect: async () => {
          collected += 1;
          return companyResult();
        },
      } as unknown as ContactDiscoveryPipeline,
      {
        unknownVerifier: verifier(
          verification({ verdict: 'irrelevant', relevance: 'irrelevant' }),
        ),
        pageFetcher: pageFetcher(),
      },
    );
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(
      company({ proposedRelevance: 'UNKNOWN' }),
      context(),
      budget,
    );

    expect(draft.primaryExclusionReason).toBe('IRRELEVANT_BUSINESS');
    expect(budget.usage.unknownEvaluations).toBe(1);
    expect(collected).toBe(0);
  });

  it('continues to contact discovery when UNKNOWN verification is positive', async () => {
    const qualifier = new ContactDiscoveryQualifier(pipeline(companyResult()), {
      unknownVerifier: verifier(verification()),
      pageFetcher: pageFetcher(),
    });
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(
      company({ proposedRelevance: 'UNKNOWN' }),
      context(),
      budget,
    );

    expect(draft.decision).toBe('ACCEPTED');
    expect(budget.usage.unknownEvaluations).toBe(1);
    expect(draft.metadata.unknownVerification).toBeTruthy();
  });

  it('resolves a missing website before contact discovery', async () => {
    const resolver: WebsiteResolver = {
      resolve: async () => ({
        identity: 'official',
        officialDomain: 'alpha.lv',
        officialUrl: 'https://alpha.lv/',
        sourceUrls: ['https://alpha.lv/'],
        fetches: 1,
        queries: 1,
      }),
    };
    let observedDomain = '';
    const qualifier = new ContactDiscoveryQualifier(
      {
        collect: async (item: SourceCompany) => {
          observedDomain = item.domain;
          return companyResult();
        },
      } as unknown as ContactDiscoveryPipeline,
      { websiteResolver: resolver },
    );
    const budget = new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);

    const draft = await qualifier.qualify(
      company({ domain: '', registrableDomain: null, name: 'Alpha SIA' }),
      context(),
      budget,
    );

    expect(observedDomain).toBe('alpha.lv');
    expect(draft.decision).toBe('ACCEPTED');
    expect(draft.resolvedDomain).toBe('alpha.lv');
  });
});
