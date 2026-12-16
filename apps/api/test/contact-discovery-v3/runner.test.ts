import { describe, expect, it } from 'vitest';

import { contactDiscoveryLimits } from '../../src/modules/contact-discovery/contact-discovery.constants.js';
import { discoverCompany } from '../../src/modules/contact-discovery/contact-discovery.runner.js';
import type {
  ContactDiscoveryDeps,
  SearchHit,
} from '../../src/modules/contact-discovery/contact-discovery.runner.js';
import type {
  ContactPage,
  ResearchSource,
  SourceCompany,
} from '../../src/modules/contact-discovery/contact-discovery.types.js';

const LIMITS = contactDiscoveryLimits({} as NodeJS.ProcessEnv);

function company(overrides: Partial<SourceCompany> = {}): SourceCompany {
  return {
    sourceIndex: 0,
    key: 'company:0:alpha.example',
    name: 'Alpha SIA',
    website: 'https://alpha.example',
    domain: 'alpha.example',
    country: 'Latvia',
    researchClassification: 'EXACT_PRODUCT',
    evidenceUrls: ['https://alpha.example/'],
    researchNote: 'Alpha — Latvia — exact product',
    profileHash: 'hash-alpha',
    ...overrides,
  };
}

function source(overrides: Partial<ResearchSource> = {}): ResearchSource {
  return {
    researchId: 'research-1',
    productName: 'Thermo Abachi Cladding',
    productDescription: 'Sauna cladding',
    commercialContext: 'Wooden cladding',
    targetCountry: 'Latvia',
    summary: 'Alpha — Latvia — exact product',
    companies: [],
    resultSchemaVersion: 2,
    inputFingerprint: 'fingerprint',
    ownerDomains: [],
    ownerCompanyNames: [],
    ...overrides,
  };
}

function deps(overrides: {
  pages?: Readonly<Record<string, ContactPage>>;
  search?: (query: string) => Promise<readonly SearchHit[]>;
  answers?: ReadonlyArray<unknown>;
  llmError?: Error;
}): ContactDiscoveryDeps {
  let call = 0;
  return {
    scrapePage: async (url) => {
      const page = overrides.pages?.[url];
      if (page === undefined) throw new Error(`Page not found: ${url}`);
      return page;
    },
    searchExa: async (query) => overrides.search?.(query) ?? [],
    llmChat: async () => {
      if (overrides.llmError !== undefined) throw overrides.llmError;
      const answer = overrides.answers?.[call];
      call += 1;
      if (answer === undefined) throw new Error('No answer configured');
      return {
        choices: [{ message: { content: JSON.stringify(answer) } }],
        usage: { prompt_tokens: 100, completion_tokens: 20 },
      };
    },
  };
}

const HOMEPAGE: ContactPage = {
  url: 'https://alpha.example/',
  title: 'Alpha',
  markdown: 'Alpha SIA. Kontakti: https://alpha.example/kontakti',
  links: ['https://alpha.example/kontakti'],
};

const CONTACT_PAGE: ContactPage = {
  url: 'https://alpha.example/kontakti',
  title: 'Kontakti',
  markdown: 'Susisiekite: info@alpha.example. Pardavimai: sales@alpha.example.',
  links: [],
};

function answer(contacts: ReadonlyArray<Record<string, unknown>>) {
  return {
    commercialFit: 'fit',
    commercialReason: 'Sauna cladding supplier in Latvia.',
    contacts,
  };
}

describe('Contact Discovery V3 runner', () => {
  it('confirms first-party contacts with a source URL and an exact quote', async () => {
    const result = await discoverCompany({
      company: company(),
      source: source(),
      limits: LIMITS,
      deps: deps({
        pages: {
          'https://alpha.example/': HOMEPAGE,
          'https://alpha.example/kontakti': CONTACT_PAGE,
        },
        answers: [
          answer([
            {
              email: 'info@alpha.example',
              kind: 'general',
              sourceUrl: 'https://alpha.example/kontakti',
              quote: 'Susisiekite: info@alpha.example.',
              belongsToCompany: 'yes',
              sourceType: 'first-party',
            },
            {
              email: 'sales@alpha.example',
              kind: 'sales',
              sourceUrl: 'https://alpha.example/kontakti',
              quote: 'Pardavimai: sales@alpha.example.',
              belongsToCompany: 'yes',
              sourceType: 'first-party',
            },
          ]),
        ],
      }),
    });

    expect(result.technicalFailure).toBe(false);
    expect(result.commercialFit).toBe('fit');
    expect(result.contacts).toHaveLength(2);
    expect(result.contacts.every((contact) => contact.confirmed)).toBe(true);
    expect(result.contacts.map((contact) => contact.sourceType)).toEqual([
      'first-party',
      'first-party',
    ]);
    expect(result.usage.fetches).toBe(2);
    expect(result.pages).toHaveLength(2);
  });

  it('records Firecrawl retry diagnostics in company usage', async () => {
    const base = deps({
      pages: {
        'https://alpha.example/': HOMEPAGE,
        'https://alpha.example/kontakti': CONTACT_PAGE,
      },
      answers: [
        answer([
          {
            email: 'info@alpha.example',
            kind: 'general',
            sourceUrl: 'https://alpha.example/kontakti',
            quote: 'Susisiekite: info@alpha.example.',
            belongsToCompany: 'yes',
            sourceType: 'first-party',
          },
        ]),
      ],
    });
    const result = await discoverCompany({
      company: company(),
      source: source(),
      limits: LIMITS,
      deps: {
        ...base,
        scrapePage: async (url, diagnostics) => {
          if (diagnostics !== undefined) {
            diagnostics.requests += 1;
            diagnostics.rateLimitResponses += 1;
            diagnostics.retries += 1;
            diagnostics.waitMs += 250;
            diagnostics.recoveredRequests += 1;
          }
          return url === 'https://alpha.example/' ? HOMEPAGE : CONTACT_PAGE;
        },
      },
    });

    expect(result.usage.firecrawlRequests).toBe(2);
    expect(result.usage.firecrawlRateLimitResponses).toBe(2);
    expect(result.usage.firecrawlRetries).toBe(2);
    expect(result.usage.firecrawlWaitMs).toBe(500);
    expect(result.usage.firecrawlRecoveredRequests).toBe(2);
  });

  it('keeps a clearly assigned catalogue contact and does not require a second source', async () => {
    const catalogue: ContactPage = {
      url: 'https://catalog.example/alpha-sia',
      title: 'Alpha SIA catalogue card',
      markdown:
        'Alpha SIA, Riga. Contact: info@alpha.example. Company card on a catalogue.',
      links: [],
    };

    const result = await discoverCompany({
      company: company({
        website: null,
        evidenceUrls: ['https://catalog.example/alpha-sia'],
      }),
      source: source(),
      limits: LIMITS,
      deps: deps({
        pages: { 'https://catalog.example/alpha-sia': catalogue },
        answers: [
          answer([
            {
              email: 'info@alpha.example',
              kind: 'general',
              sourceUrl: 'https://catalog.example/alpha-sia',
              quote: 'Alpha SIA, Riga. Contact: info@alpha.example.',
              belongsToCompany: 'yes',
              sourceType: 'directory',
            },
          ]),
        ],
      }),
    });

    expect(result.contacts).toHaveLength(1);
    expect(result.contacts[0]?.confirmed).toBe(true);
    expect(result.contacts[0]?.sourceType).toBe('directory');
  });

  it('performs the supplementary check when ownership is uncertain', async () => {
    const extra: ContactPage = {
      url: 'https://alpha.example/apie',
      title: 'Apie',
      markdown: 'Alpha SIA komanda. Kontaktas: info@alpha.example.',
      links: [],
    };
    let calls = 0;
    const dependencies = deps({
      pages: {
        'https://alpha.example/': HOMEPAGE,
        'https://alpha.example/kontakti': CONTACT_PAGE,
        'https://alpha.example/apie': extra,
      },
      search: async () => [{ url: 'https://alpha.example/apie', title: 'Apie' }],
      answers: [
        answer([
          {
            email: 'info@alpha.example',
            kind: 'general',
            sourceUrl: 'https://alpha.example/kontakti',
            quote: 'Susisiekite: info@alpha.example.',
            belongsToCompany: 'uncertain',
            sourceType: 'first-party',
          },
        ]),
        answer([
          {
            email: 'info@alpha.example',
            kind: 'general',
            sourceUrl: 'https://alpha.example/apie',
            quote: 'Kontaktas: info@alpha.example.',
            belongsToCompany: 'yes',
            sourceType: 'first-party',
          },
        ]),
      ],
    });

    const result = await discoverCompany({
      company: company(),
      source: source(),
      limits: { ...LIMITS, maxScrapesPerCompany: 4 },
      deps: {
        ...dependencies,
        searchExa: async (query) => {
          calls += 1;
          return dependencies.searchExa(query, 5, 'Latvia');
        },
      },
    });

    expect(calls).toBe(1);
    expect(result.usage.llmCalls).toBe(2);
    expect(result.contacts[0]?.confirmed).toBe(true);
  });

  it('stores an address that stays unconfirmed but never marks it sendable', async () => {
    const result = await discoverCompany({
      company: company(),
      source: source(),
      limits: LIMITS,
      deps: deps({
        pages: {
          'https://alpha.example/': HOMEPAGE,
          'https://alpha.example/kontakti': CONTACT_PAGE,
        },
        answers: [
          answer([
            {
              email: 'info@alpha.example',
              kind: 'general',
              sourceUrl: 'https://alpha.example/kontakti',
              quote: 'Susisiekite: info@alpha.example.',
              belongsToCompany: 'uncertain',
              sourceType: 'first-party',
            },
          ]),
        ],
      }),
    });

    expect(result.contacts).toHaveLength(1);
    expect(result.contacts[0]?.confirmed).toBe(false);
    expect(result.usage.contactsConfirmed).toBe(0);
    expect(result.usage.contactsUnconfirmed).toBe(1);
  });

  it('does not confirm a contact sourced only from an Exa library page', async () => {
    const exaLibrary: ContactPage = {
      url: 'https://exa.ai/library/place/alpha',
      title: 'Alpha SIA library record',
      markdown: 'Alpha SIA. Contact: info@alpha.example.',
      links: [],
    };

    const result = await discoverCompany({
      company: company({
        website: null,
        evidenceUrls: ['https://exa.ai/library/place/alpha'],
      }),
      source: source(),
      limits: { ...LIMITS, maxLlmPerCompany: 1 },
      deps: deps({
        pages: { 'https://exa.ai/library/place/alpha': exaLibrary },
        answers: [
          answer([
            {
              email: 'info@alpha.example',
              kind: 'general',
              sourceUrl: 'https://exa.ai/library/place/alpha',
              quote: 'Alpha SIA. Contact: info@alpha.example.',
              belongsToCompany: 'yes',
              sourceType: 'directory',
            },
          ]),
        ],
      }),
    });

    expect(result.contacts).toHaveLength(1);
    expect(result.contacts[0]?.confirmed).toBe(false);
    expect(result.usage.contactsConfirmed).toBe(0);
    expect(result.usage.contactsUnconfirmed).toBe(1);
  });

  it('treats a provider failure as technical, not as a commercial verdict', async () => {
    const result = await discoverCompany({
      company: company(),
      source: source(),
      limits: LIMITS,
      deps: deps({
        pages: { 'https://alpha.example/': HOMEPAGE },
        llmError: new Error('provider unavailable'),
      }),
    });

    expect(result.technicalFailure).toBe(true);
    expect(result.error).toContain('provider unavailable');
    expect(result.contacts).toHaveLength(0);
    expect(result.commercialFit).toBe('uncertain');
  });

  it('keeps a company successful when one page fails but alternative evidence succeeded', async () => {
    const base = deps({
      pages: { 'https://alpha.example/': HOMEPAGE },
      answers: [answer([]), answer([])],
    });
    const result = await discoverCompany({
      company: company(),
      source: source(),
      limits: LIMITS,
      deps: {
        ...base,
        scrapePage: async (url) => {
          if (url === 'https://alpha.example/kontakti') {
            throw new Error('Firecrawl scrape error 429: rate limited');
          }
          return HOMEPAGE;
        },
      },
    });

    expect(result.technicalFailure).toBe(false);
    expect(result.error).toBeNull();
    expect(result.pages).toHaveLength(1);
    expect(result.usage.fetches).toBe(1);
  });

  it('does not persist raw provider payloads in company diagnostics', async () => {
    const base = deps({});
    const result = await discoverCompany({
      company: company(),
      source: source(),
      limits: LIMITS,
      deps: {
        ...base,
        scrapePage: async () => {
          throw new Error(
            'Firecrawl scrape error 500: {"token":"synthetic-secret"}',
          );
        },
      },
    });

    expect(result.technicalFailure).toBe(true);
    expect(result.error).toBe('Firecrawl scrape error 500:');
    expect(result.error).not.toContain('synthetic-secret');
  });

  it('caps the response at three contacts and drops invented or unsupported ones', async () => {
    const result = await discoverCompany({
      company: company(),
      source: source(),
      limits: LIMITS,
      deps: deps({
        pages: {
          'https://alpha.example/': HOMEPAGE,
          'https://alpha.example/kontakti': CONTACT_PAGE,
        },
        answers: [
          answer([
            {
              email: 'info@alpha.example',
              kind: 'general',
              sourceUrl: 'https://alpha.example/kontakti',
              quote: 'Susisiekite: info@alpha.example.',
              belongsToCompany: 'yes',
            },
            {
              email: 'sales@alpha.example',
              kind: 'sales',
              sourceUrl: 'https://alpha.example/kontakti',
              quote: 'Pardavimai: sales@alpha.example.',
              belongsToCompany: 'yes',
            },
            {
              email: 'invented@alpha.example',
              kind: 'other',
              sourceUrl: 'https://alpha.example/kontakti',
              quote: 'Invented quote',
              belongsToCompany: 'yes',
            },
            {
              email: 'extra@alpha.example',
              kind: 'other',
              sourceUrl: 'https://alpha.example/kontakti',
              quote: 'Susisiekite: info@alpha.example.',
              belongsToCompany: 'yes',
            },
            {
              email: 'fifth@alpha.example',
              kind: 'other',
              sourceUrl: 'https://alpha.example/kontakti',
              quote: 'Pardavimai: sales@alpha.example.',
              belongsToCompany: 'yes',
            },
          ]),
        ],
      }),
    });

    expect(result.contacts).toHaveLength(2);
    expect(result.contacts.map((contact) => contact.email)).toEqual([
      'info@alpha.example',
      'sales@alpha.example',
    ]);
    expect(result.contacts.some((contact) => contact.email === 'invented@alpha.example')).toBe(false);
  });
});
