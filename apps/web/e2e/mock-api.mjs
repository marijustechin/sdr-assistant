import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

/**
 * Deterministic stand-in for the NestJS API, used only by the Playwright suite.
 *
 * The real API starts paid Exa/DeepSeek calls on `POST /research`, so E2E tests
 * must never touch it. The Next server is started with `API_URL` pointing here.
 *
 * Stateful jobs advance one step per `GET /research/:id` (first call = server
 * render, following calls = browser polling), which is exactly what the polling
 * tests need. `POST /__reset` restores the initial state between tests.
 */

const PORT = Number(process.env.MOCK_API_PORT ?? 4200);

const CREATED_AT = '2026-11-14T08:51:00.000Z';

function product(overrides) {
  return {
    id: 'p-abachi',
    name: 'Thermo Abachi Cladding',
    description:
      'Thermally modified Abachi cladding designed primarily for sauna interiors and premium wall or ceiling applications.',
    commercialContext:
      'Sell to distributors and sauna manufacturers in Lithuania.',
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

const LONG_DESCRIPTION = Array.from(
  { length: 60 },
  (value, index) =>
    `Line ${index + 1}: thermally modified timber for demanding interiors.`,
).join('\n');

const PRODUCTS = [
  product(),
  product({
    id: 'p-long',
    name: 'Industrial Catalogue',
    description: LONG_DESCRIPTION,
  }),
];

function job(overrides) {
  return {
    id: 'job-done',
    productId: 'p-abachi',
    country: 'Lithuania',
    commercialContext: '',
    status: 'QUEUED',
    stage: null,
    result: null,
    error: null,
    lastHeartbeatAt: null,
    openaiResponseId: null,
    searchCount: 0,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

/**
 * Synthetic research results for the SDR-007 rendered scenarios.
 *
 * Every value below is invented test data. Domains use the reserved `.test`
 * suffix and contacts are clearly synthetic. The shapes mirror the persisted
 * production contract (`schemaVersion: 1`) and the documented historical
 * variations; no private research file or row is copied.
 */
const SYNTHETIC_COMPANIES = [
  {
    domain: 'alpha-sauna.test',
    registrableDomain: 'alpha-sauna.test',
    status: 'profiled',
    company: {
      name: 'Alpha Sauna OÜ',
      legalName: 'Alpha Sauna OÜ',
      code: 'EE12345678',
      vat: 'EE12345678',
      address: 'Synthetic 1',
      city: 'Tallinn',
      country: 'Estonia',
      emails: [
        {
          value: 'sales@alpha-sauna.test',
          label: 'sales',
          sourceUrl: 'https://alpha-sauna.test/contact',
        },
        {
          value: 'info@alpha-sauna.test',
          label: 'general',
          sourceUrl: 'https://alpha-sauna.test/contact',
        },
      ],
      phones: [
        {
          value: '+372 6000 0001',
          normalised: '+37260000001',
          label: 'sales',
          sourceUrl: 'https://alpha-sauna.test/contact',
        },
      ],
      contactFormUrl: 'https://alpha-sauna.test/contact',
      sources: ['https://alpha-sauna.test', 'https://alpha-sauna.test/about'],
    },
    offers: [
      {
        id: '03-0001',
        item: 'Synthetic sauna bench',
        verdict: 'a',
        traits: {
          medienos_rusis: 'confirmed',
          apdorojimas: 'differs',
        },
        pageIds: ['03-0001'],
        sourceUrl: 'https://alpha-sauna.test/bench',
        marketFrom03: {
          status: 'target',
          note: 'Synthetic stage-03 note.',
          sourceUrl: 'https://alpha-sauna.test/bench',
          quote: 'We deliver this bench across Germany.',
        },
        market: {
          status: 'target',
          resolvedBy: 'evidence',
          basis: '03',
          evidence: [
            {
              channel: 'delivery',
              direction: 'allows',
              scope: 'domain',
              appliesTo: ['03-0001'],
              quote: 'Delivery to Germany is available.',
              sourceUrl: 'https://alpha-sauna.test/delivery',
            },
          ],
          channels: {
            delivery: 'open',
            pickup: 'unknown',
            purchase: 'unknown',
          },
          conflict: false,
        },
        prices: [
          {
            amount: 1250,
            currency: 'EUR',
            unit: 'm2',
            vatIncluded: true,
            priceType: 'from',
            variant: 'Bench A',
            quote: 'From 1,250 EUR per m².',
            sourceUrl: 'https://alpha-sauna.test/bench',
          },
          {
            amount: 1490,
            currency: 'EUR',
            unit: 'pc',
            vatIncluded: true,
            priceType: 'exact',
            variant: 'Bench B',
            quote: 'Synthetic per-piece price.',
            sourceUrl: 'https://alpha-sauna.test/bench-piece',
          },
        ],
      },
      {
        id: '03-0002',
        item: 'Synthetic bench cushion',
        verdict: 'b',
        traits: {},
        pageIds: [],
        sourceUrl: 'https://alpha-sauna.test/cushion',
        marketFrom03: 'Legacy-style market note for this offer.',
        market: {
          status: 'unclear',
          resolvedBy: 'none',
          evidence: [],
          channels: {},
          conflict: false,
        },
        prices: [],
      },
    ],
  },
  {
    domain: 'beta-wood.test',
    registrableDomain: 'beta-wood.test',
    status: 'needs_review',
    company: {
      name: null,
      legalName: null,
      code: null,
      vat: null,
      address: null,
      city: null,
      country: null,
      emails: [
        {
          value: 'INFO@alpha-sauna.test',
          label: null,
          sourceUrl: 'https://beta-wood.test/contact',
        },
      ],
      phones: [],
      contactFormUrl: null,
      sources: ['https://beta-wood.test'],
    },
    offers: [
      {
        id: '03-0003',
        item: 'Synthetic cedar panel',
        verdict: 'b',
        traits: {},
        pageIds: ['03-0003'],
        marketFrom03: 'Synthetic historical market note.',
        market: {
          status: 'unclear',
          resolvedBy: 'none',
          evidence: [],
          channels: {},
          conflict: false,
        },
        prices: [],
      },
    ],
  },
  {
    domain: 'gamma-heat.test',
    registrableDomain: 'gamma-heat.test',
    status: 'profiled',
    company: {
      name: 'Gamma Heat GmbH',
      legalName: 'Gamma Heat GmbH',
      code: 'DE12345678',
      vat: 'DE123456789',
      address: 'Synthetic 2',
      city: 'Berlin',
      country: 'Germany',
      emails: [],
      phones: [
        {
          value: '+49 30 0000002',
          normalised: '+49300000002',
          label: 'general',
          sourceUrl: 'https://gamma-heat.test/contact',
        },
      ],
      contactFormUrl: 'data:text/html,<script>alert(1)</script>',
      sources: ['https://gamma-heat.test'],
    },
    offers: [
      {
        id: '03-0004',
        item: 'Synthetic heater',
        verdict: 'b',
        traits: { leistung: 'unknown' },
        pageIds: ['03-0004'],
        sourceUrl: 'javascript:alert(1)',
        marketFrom03: {
          status: 'unclear',
          note: 'Synthetic note',
          sourceUrl: 'https://gamma-heat.test/note',
          quote: null,
        },
        market: {
          status: 'unclear',
          resolvedBy: 'evidence',
          evidence: [
            {
              channel: 'purchase',
              direction: 'restricts',
              scope: 'offer',
              appliesTo: ['03-0004'],
              quote: 'Synthetic restriction quote',
              sourceUrl: 'https://gamma-heat.test/restriction',
            },
          ],
          channels: {
            delivery: 'open',
            pickup: 'closed',
            purchase: 'closed',
          },
          conflict: true,
        },
        prices: [
          {
            amount: 0,
            currency: 'EUR',
            unit: 'pc',
            vatIncluded: false,
            priceType: 'exact',
            variant: null,
            quote: 'Synthetic zero price.',
            sourceUrl: 'https://gamma-heat.test/price',
          },
        ],
      },
    ],
  },
  {
    domain: 'delta-klamp.test',
    registrableDomain: 'delta-klamp.test',
    status: 'needs_review',
    company: {
      name: 'Delta Klamp',
      legalName: null,
      code: null,
      vat: null,
      address: null,
      city: null,
      country: null,
      emails: [],
      phones: [],
      contactFormUrl: null,
      sources: [],
    },
    offers: [
      {
        id: '03-0005',
        item: 'Synthetic clamp',
        verdict: 'b',
        traits: {},
        pageIds: [],
        sourceUrl: 'https://delta-klamp.test/clamp',
        marketFrom03: {
          status: 'target',
          note: null,
          sourceUrl: 'https://delta-klamp.test/clamp',
          quote: 'Synthetic quote',
        },
        market: {
          status: 'target',
          resolvedBy: 'evidence',
          evidence: [],
          channels: {},
          conflict: false,
        },
        prices: [
          {
            amount: 89,
            currency: 'USD',
            unit: 'm',
            vatIncluded: null,
            priceType: 'exact',
            variant: 'Clamp set',
            quote: 'Synthetic USD price.',
            sourceUrl: 'https://delta-klamp.test/price',
          },
        ],
      },
    ],
  },
  {
    domain: 'epsilon-puu.test',
    registrableDomain: 'epsilon-puu.test',
    status: 'rejected',
    company: {
      name: null,
      legalName: null,
      code: null,
      vat: null,
      address: null,
      city: null,
      country: null,
      emails: [],
      phones: [],
      contactFormUrl: null,
      sources: ['https://epsilon-puu.test'],
    },
    offers: [],
  },
  {
    domain: 'zeta-profile.test',
    registrableDomain: 'zeta-profile.test',
    status: 'error',
    error: {
      code: 'fetch_failed',
      message: 'Synthetic fetch failure.',
    },
    company: {
      name: 'Zeta Profile',
      legalName: null,
      code: null,
      vat: null,
      address: null,
      city: null,
      country: null,
      emails: [],
      phones: [],
      contactFormUrl: null,
      sources: [],
    },
    offers: [],
  },
];

const SYNTHETIC_SUMMARY = {
  domains: 6,
  reused: 0,
  firstCallOnly: 4,
  secondCall: 1,
  secondCallFailed: 0,
  errors: 1,
  newFetches: 5,
  newLlmCalls: 6,
  newPromptTokens: 1200,
  newCompletionTokens: 300,
};

const LONG_SYNTHETIC_QUOTE = 'Synthetic long evidence text. '.repeat(800);

function syntheticManyCompanies() {
  return Array.from({ length: 60 }, (value, index) => {
    const number = index + 1;

    return {
      domain: `company-${number}.test`,
      registrableDomain: `company-${number}.test`,
      status: 'profiled',
      company: {
        name: `Synthetic Company ${number}`,
        legalName: null,
        code: null,
        vat: null,
        address: null,
        city: null,
        country: null,
        emails:
          index % 2 === 0
            ? [
                {
                  value: `sales@company-${number}.test`,
                  label: 'sales',
                  sourceUrl: `https://company-${number}.test/contact`,
                },
              ]
            : [],
        phones: [],
        contactFormUrl: null,
        sources: [`https://company-${number}.test`],
      },
      offers: [
        {
          id: `03-${String(number).padStart(4, '0')}`,
          item: `Synthetic offer ${number}`,
          verdict: 'b',
          traits: {
            trait_family: index % 2 === 0 ? 'confirmed' : 'unknown',
          },
          pageIds: [],
          sourceUrl: `https://company-${number}.test/offer`,
          marketFrom03: {
            status: 'unclear',
            note: null,
            sourceUrl: `https://company-${number}.test/offer`,
            quote: index === 59 ? LONG_SYNTHETIC_QUOTE : 'Synthetic quote',
          },
          market: {
            status: 'unclear',
            resolvedBy: 'none',
            evidence: [],
            channels: {},
            conflict: false,
          },
          prices: [],
        },
      ],
    };
  });
}

const READABLE_MALFORMED_RESULT = {
  domain: 'malformed-ok.test',
  registrableDomain: 'malformed-ok.test',
  status: 'profiled',
  company: {
    name: 'Readable Company',
    legalName: null,
    code: null,
    vat: null,
    address: null,
    city: null,
    country: null,
    emails: [],
    phones: [],
    contactFormUrl: null,
    sources: [],
  },
  offers: [
    {
      id: '03-0090',
      item: 'Readable offer',
      verdict: 'b',
      traits: {},
      pageIds: [],
      sourceUrl: 'https://malformed-ok.test/offer',
      marketFrom03: null,
      market: {
        status: 'unclear',
        resolvedBy: 'none',
        evidence: [],
        channels: {},
        conflict: false,
      },
      prices: [],
    },
  ],
};

/**
 * Synthetic Research V2 result. The shape mirrors `schemaVersion: 2`; every
 * company, domain and evidence URL below is invented test data.
 */
const V2_RESULT = {
  schemaVersion: 2,
  completedThrough: '01-llm-research',
  summary:
    '# Synthetic market research\n\nA synthetic research summary for rendered tests.',
  companies: [
    {
      section: 'EXACT_PRODUCT',
      name: 'Alpha Sauna OÜ',
      website: 'alpha-sauna.test',
      country: 'Lithuania',
      proposedRelevance: 'EXACT_PRODUCT',
      evidenceUrls: ['https://alpha-sauna.test/product'],
    },
    {
      section: 'PRODUCT_CATEGORY',
      name: 'Beta Cladding UAB',
      website: 'beta-cladding.test',
      country: 'Lithuania',
      proposedRelevance: 'PRODUCT_CATEGORY',
      evidenceUrls: ['https://beta-cladding.test/offer'],
    },
    {
      section: 'UNKNOWN',
      name: 'Gamma Timber',
      website: null,
      country: 'Lithuania',
      proposedRelevance: 'UNKNOWN',
      evidenceUrls: [],
    },
  ],
  parse: { tableRows: 3, candidateRows: 3, unreadableRows: 0 },
  stats: {
    durationMs: 1_204_000,
    searchCount: 47,
    model: 'gpt-6.2-sol',
    providerStatus: 'completed',
    usage: {
      input_tokens: 316_798,
      input_tokens_details: { cached_tokens: 0 },
      output_tokens: 14_556,
      output_tokens_details: { reasoning_tokens: 9_231 },
      total_tokens: 331_354,
    },
    toolUsage: { web_search: { num_requests: 47 } },
    responseCreatedAt: '2026-12-03T15:41:30.000Z',
    responseCompletedAt: '2026-12-03T16:01:34.000Z',
  },
  warnings: [],
};

const CANDIDATES_JOB = job({
  id: 'job-candidates',
  productId: 'p-abachi',
  country: 'Lithuania',
  commercialContext: 'Synthetic cladding category.',
  status: 'COMPLETED',
  openaiResponseId: 'resp_candidates',
  searchCount: 47,
  createdAt: '2026-12-03T15:41:30.000Z',
  updatedAt: '2026-12-03T16:01:34.000Z',
  result: V2_RESULT,
});

const RESULT_JOBS = {
  'job-many': job({
    id: 'job-many',
    productId: 'p-long',
    country: 'Netherlands',
    status: 'COMPLETED',
    createdAt: '2026-11-22T09:00:00.000Z',
    updatedAt: '2026-11-22T09:40:00.000Z',
    result: {
      schemaVersion: 1,
      completedThrough: '04-company-profiling',
      resultsPerQuery: 25,
      summary: { domains: 60, errors: 0 },
      companies: syntheticManyCompanies(),
    },
  }),
  'job-profiles': job({
    id: 'job-profiles',
    productId: 'p-long',
    country: 'Germany',
    status: 'COMPLETED',
    createdAt: '2026-11-21T09:00:00.000Z',
    updatedAt: '2026-11-21T09:30:00.000Z',
    result: {
      schemaVersion: 1,
      completedThrough: '04-company-profiling',
      resultsPerQuery: 25,
      summary: SYNTHETIC_SUMMARY,
      companies: SYNTHETIC_COMPANIES,
    },
  }),

  'job-stage05-v3': job({
    id: 'job-stage05-v3',
    productId: 'p-long',
    country: 'Latvia',
    status: 'COMPLETED',
    createdAt: '2026-12-11T09:00:00.000Z',
    updatedAt: '2026-12-11T09:31:00.000Z',
    result: {
      ...V2_RESULT,
      companies: [
        {
          section: 'EXACT_PRODUCT',
          name: 'V3 Alpha SIA',
          website: 'v3-alpha.test',
          country: 'Latvia',
          proposedRelevance: 'EXACT_PRODUCT',
          evidenceUrls: ['https://v3-alpha.test/'],
        },
        {
          section: 'PRODUCT_CATEGORY',
          name: 'V3 Beta SIA',
          website: 'v3-beta.test',
          country: 'Latvia',
          proposedRelevance: 'PRODUCT_CATEGORY',
          evidenceUrls: ['https://v3-beta.test/'],
        },
      ],
      parse: { tableRows: 2, candidateRows: 2, unreadableRows: 0 },
    },
  }),

  'job-malformed': job({
    id: 'job-malformed',
    productId: 'p-long',
    country: 'Poland',
    status: 'COMPLETED',
    createdAt: '2026-11-19T09:00:00.000Z',
    updatedAt: '2026-11-19T09:10:00.000Z',
    result: {
      schemaVersion: 1,
      completedThrough: '04-company-profiling',
      companies: [
        READABLE_MALFORMED_RESULT,
        { status: 'profiled' },
        { domain: 'broken.test' },
      ],
    },
  }),
  'job-empty': job({
    id: 'job-empty',
    productId: 'p-long',
    country: 'Lithuania',
    status: 'COMPLETED',
    createdAt: '2026-11-18T09:00:00.000Z',
    updatedAt: '2026-11-18T09:05:00.000Z',
    result: {
      schemaVersion: 1,
      completedThrough: '04-company-profiling',
      companies: [],
    },
  }),
  'job-history': job({
    id: 'job-history',
    productId: 'p-long',
    country: 'Hungary',
    status: 'COMPLETED',
    createdAt: '2026-11-17T09:00:00.000Z',
    updatedAt: '2026-11-17T09:05:00.000Z',
    result: {
      completedThrough: '02-page-collection',
      identificationPageCount: 12,
      selectedPageCount: 5,
      resultsPerQuery: 20,
    },
  }),
  'job-unsupported': job({
    id: 'job-unsupported',
    productId: 'p-long',
    country: 'Latvia',
    status: 'COMPLETED',
    createdAt: '2026-11-16T09:00:00.000Z',
    updatedAt: '2026-11-16T09:05:00.000Z',
    result: { unexpected: 'shape' },
  }),
  'job-null-result': job({
    id: 'job-null-result',
    productId: 'p-long',
    country: 'Estonia',
    status: 'COMPLETED',
    createdAt: '2026-11-15T09:00:00.000Z',
    updatedAt: '2026-11-15T09:05:00.000Z',
    result: null,
  }),
};

const STAGE05_RUN_ID = 'run-stage05-e2e';
const STAGE05_RUN = {
  id: STAGE05_RUN_ID,
  researchId: 'job-profiles',
  status: 'COMPLETED',
  trigger: 'MANUAL',
  targetCountry: 'Germany',
  qualificationVersion: 'contact-discovery-v1',
  policyVersion: 'contact-discovery-v1',
  promptVersion: null,
  inputFingerprint: 'stage05-e2e',
  companyCount: 4,
  processedCount: 4,
  acceptedCount: 3,
  excludedCount: 1,
  technicalFailureCount: 0,
  usage: {
    llmCalls: 0,
    promptTokens: 0,
    completionTokens: 0,
    fetches: 7,
    searches: 1,
    retries: 0,
  },
  startedAt: '2026-11-21T09:30:00.000Z',
  completedAt: '2026-11-21T09:31:00.000Z',
  publishedAt: '2026-11-21T09:31:00.000Z',
  supersededAt: null,
  error: null,
};

const STAGE05_RUNNING_JOB = job({
  id: 'job-stage05-running',
  productId: 'p-long',
  country: 'Lithuania',
  status: 'COMPLETED',
  createdAt: '2026-11-21T09:00:00.000Z',
  updatedAt: '2026-11-21T09:30:00.000Z',
  result: {
    schemaVersion: 1,
    completedThrough: '04-company-profiling',
    companies: SYNTHETIC_COMPANIES,
  },
});
const STAGE05_RUNNING = {
  ...STAGE05_RUN,
  id: 'run-stage05-running',
  researchId: 'job-stage05-running',
  status: 'RUNNING',
  acceptedCount: 0,
  excludedCount: 0,
  processedCount: 0,
  technicalFailureCount: 0,
  completedAt: null,
  publishedAt: null,
};

function stage05Email(value, ownership = 'usable') {
  return {
    value,
    ownership,
    employeeName: null,
    employeePosition: null,
    employeeAssociation: 'unknown',
    sources: [
      {
        origin: 'homepage',
        method: 'mailto',
        sourceUrl: `https://${value.split('@')[1]}/contact`,
      },
    ],
  };
}

function stage05Contact(domain, name, emails, phones = [], addresses = []) {
  return {
    domain,
    companyName: name,
    emails,
    phones,
    addresses,
    registrationIdentifiers: [{ value: `REG-${domain}`, kind: 'vatID' }],
    retained: true,
    exclusionReason: null,
    targetCountry: 'Germany',
    targetCountryCode: 'DE',
  };
}

const STAGE05_RESULTS = [
  {
    id: 'stage05-result-alpha',
    runId: STAGE05_RUN_ID,
    decision: 'ACCEPTED',
    primaryExclusionReason: null,
    source: {
      researchId: 'job-profiles',
      sourceCompanyIndex: 0,
      sourceCompanyKey: 'alpha-sauna.test',
      domain: 'alpha-sauna.test',
      profileHash: 'hash-alpha',
      name: 'Alpha Sauna OÜ',
      legalName: null,
      country: 'Estonia',
    },
    metadata: {
      contactDiscovery: stage05Contact(
        'alpha-sauna.test',
        'Alpha Sauna OÜ',
        [
          stage05Email('sales@alpha-sauna.test'),
          stage05Email('info@alpha-sauna.test'),
          stage05Email('partner@distributor.test', 'partner'),
        ],
        [
          {
            normalized: '+37260000001',
            originalValues: ['+372 6000 0001'],
            countries: ['EE'],
            local: false,
            reliableForeign: true,
            ambiguous: false,
            sourceUrls: ['https://alpha-sauna.test/contact'],
          },
        ],
        [
          {
            value: 'Synthetic 1, Tallinn, Estonia',
            structured: {
              streetAddress: 'Synthetic 1',
              addressLocality: 'Tallinn',
              addressCountry: 'Estonia',
            },
            sourceUrls: ['https://alpha-sauna.test/contact'],
          },
        ],
      ),
    },
  },
  {
    id: 'stage05-result-beta',
    runId: STAGE05_RUN_ID,
    decision: 'ACCEPTED',
    primaryExclusionReason: null,
    source: {
      researchId: 'job-profiles',
      sourceCompanyIndex: 1,
      sourceCompanyKey: 'beta-wood.test',
      domain: 'beta-wood.test',
      profileHash: 'hash-beta',
      name: null,
      legalName: null,
      country: 'Estonia',
    },
    metadata: {
      contactDiscovery: stage05Contact('beta-wood.test', null, [
        stage05Email('hello@beta-wood.test'),
      ]),
    },
  },
  {
    id: 'stage05-result-gamma',
    runId: STAGE05_RUN_ID,
    decision: 'ACCEPTED',
    primaryExclusionReason: null,
    source: {
      researchId: 'job-profiles',
      sourceCompanyIndex: 2,
      sourceCompanyKey: 'gamma-heat.test',
      domain: 'gamma-heat.test',
      profileHash: 'hash-gamma',
      name: 'Gamma Heat GmbH',
      legalName: null,
      country: 'Germany',
    },
    metadata: {
      contactDiscovery: stage05Contact('gamma-heat.test', 'Gamma Heat GmbH', [
        stage05Email('team@gamma-heat.test'),
      ]),
    },
  },
  {
    id: 'stage05-result-delta',
    runId: STAGE05_RUN_ID,
    decision: 'EXCLUDED',
    primaryExclusionReason: 'EMAIL_NOT_FOUND',
    source: {
      researchId: 'job-profiles',
      sourceCompanyIndex: 3,
      sourceCompanyKey: 'delta.test',
      domain: 'delta.test',
      profileHash: 'hash-delta',
      name: 'Delta Test',
      legalName: null,
      country: 'Germany',
    },
    metadata: {
      contactDiscovery: {
        domain: 'delta.test',
        companyName: 'Delta Test',
        emails: [],
        phones: [],
        addresses: [],
        registrationIdentifiers: [],
        retained: false,
        exclusionReason: 'MISSING_USABLE_COMPANY_EMAIL',
      },
    },
  },
];

const STAGE05_V3_RUN_ID = 'run-stage05-v3-e2e';
const STAGE05_V3_RUN = {
  ...STAGE05_RUN,
  id: STAGE05_V3_RUN_ID,
  researchId: 'job-stage05-v3',
  targetCountry: 'Latvia',
  qualificationVersion: 'contact-discovery-v3',
  policyVersion: 'contact-discovery-v3-policy-v1',
  promptVersion: 'contact-discovery-v3-prompt-v1',
  inputFingerprint: 'stage05-v3-e2e',
  companyCount: 2,
  processedCount: 2,
  acceptedCount: 1,
  excludedCount: 1,
  technicalFailureCount: 0,
  publishedAt: '2026-12-11T09:31:00.000Z',
  completedAt: '2026-12-11T09:31:00.000Z',
  startedAt: '2026-12-11T09:30:00.000Z',
};

function stage05V3Email(value, confirmed) {
  return {
    value,
    ownership: confirmed ? 'usable' : 'uncertain',
    confirmed,
    employeeName: null,
    employeePosition: null,
    employeeAssociation: null,
    kind: 'general',
    sourceType: 'first-party',
    belongsToCompany: confirmed ? 'yes' : 'uncertain',
    quote: `Contact: ${value}`,
    sources: [
      {
        origin: 'firecrawl',
        method: 'page',
        sourceUrl: 'https://v3-alpha.test/kontakti',
        quote: `Contact: ${value}`,
      },
    ],
  };
}

function stage05V3Contact(domain, name, emails) {
  return {
    domain,
    companyName: name,
    emails,
    phones: [],
    addresses: [],
    registrationIdentifiers: [],
    retained: true,
    exclusionReason: null,
    validation: {
      contractVersion: 4,
      confirmedCount: emails.filter((email) => email.confirmed).length,
      unconfirmedCount: emails.filter((email) => !email.confirmed).length,
      maxContacts: 3,
      researchClassification: 'EXACT_PRODUCT',
      commercialFit: 'fit',
    },
    communicationBlockers: [],
  };
}

const STAGE05_V3_RESULTS = [
  {
    id: 'stage05-v3-result-alpha',
    runId: STAGE05_V3_RUN_ID,
    decision: 'ACCEPTED',
    primaryExclusionReason: null,
    source: {
      researchId: 'job-stage05-v3',
      sourceCompanyIndex: 0,
      sourceCompanyKey: 'company:0:v3-alpha.test',
      domain: 'v3-alpha.test',
      profileHash: 'hash-v3-alpha',
      name: 'V3 Alpha SIA',
      legalName: null,
      country: 'Latvia',
    },
    commercialStatus: 'QUALIFIED',
    contactStatus: 'VERIFIED_CONTACT',
    operationalStatus: 'COMPLETED',
    communicationReady: true,
    communicationBlockers: [],
    metadata: {
      contactDiscovery: stage05V3Contact('v3-alpha.test', 'V3 Alpha SIA', [
        stage05V3Email('info@v3-alpha.test', true),
        stage05V3Email('unconfirmed@v3-alpha.test', false),
      ]),
    },
  },
  {
    id: 'stage05-v3-result-beta',
    runId: STAGE05_V3_RUN_ID,
    decision: 'EXCLUDED',
    primaryExclusionReason: 'IRRELEVANT_BUSINESS',
    source: {
      researchId: 'job-stage05-v3',
      sourceCompanyIndex: 1,
      sourceCompanyKey: 'company:1:v3-beta.test',
      domain: 'v3-beta.test',
      profileHash: 'hash-v3-beta',
      name: 'V3 Beta SIA',
      legalName: null,
      country: 'Latvia',
    },
    commercialStatus: 'NOT_QUALIFIED',
    contactStatus: 'NOT_EVALUATED',
    operationalStatus: 'COMPLETED',
    communicationReady: false,
    communicationBlockers: ['COMMERCIAL_NOT_QUALIFIED'],
    metadata: {
      contactDiscovery: {
        domain: 'v3-beta.test',
        companyName: 'V3 Beta SIA',
        emails: [],
        phones: [],
        addresses: [],
        registrationIdentifiers: [],
        retained: false,
        exclusionReason: 'IRRELEVANT_BUSINESS',
        validation: {
          contractVersion: 4,
          confirmedCount: 0,
          unconfirmedCount: 0,
          maxContacts: 3,
          researchClassification: 'PRODUCT_CATEGORY',
          commercialFit: 'mismatch',
        },
        communicationBlockers: ['COMMERCIAL_NOT_QUALIFIED'],
      },
    },
  },
];

const STAGE05_V3_RERUN_RUN_ID = 'run-stage05-v3-rerun-e2e';
const STAGE05_V3_RERUN_RESULTS = [
  {
    ...STAGE05_V3_RESULTS[0],
    id: 'stage05-v3-rerun-result-alpha',
    runId: STAGE05_V3_RERUN_RUN_ID,
  },
  {
    ...STAGE05_V3_RESULTS[0],
    id: 'stage05-v3-rerun-result-beta',
    runId: STAGE05_V3_RERUN_RUN_ID,
    source: {
      ...STAGE05_V3_RESULTS[0].source,
      sourceCompanyIndex: 1,
      sourceCompanyKey: 'company:1:v3-beta.test',
      domain: 'v3-beta.test',
      profileHash: 'hash-v3-beta',
      name: 'V3 Beta SIA',
    },
    metadata: {
      contactDiscovery: stage05V3Contact('v3-beta.test', 'V3 Beta SIA', [
        stage05V3Email('info@v3-beta.test', true),
      ]),
    },
  },
];

const STAGE05_INCOMPLETE_JOB = job({
  id: 'job-stage05-incomplete',
  productId: 'p-long',
  country: 'Spain',
  status: 'COMPLETED',
  createdAt: '2026-12-15T14:00:00.000Z',
  updatedAt: '2026-12-15T14:47:00.000Z',
  result: V2_RESULT,
});
const STAGE05_WAITING_JOB = job({
  id: 'job-stage05-waiting',
  productId: 'p-long',
  country: 'Spain',
  status: 'COMPLETED',
  createdAt: '2026-12-15T14:00:00.000Z',
  updatedAt: '2026-12-15T14:47:00.000Z',
  result: V2_RESULT,
});

const STAGE05_INCOMPLETE_RUN_ID = 'run-stage05-incomplete-e2e';
const STAGE05_INCOMPLETE_RECOVERED_RUN_ID =
  'run-stage05-incomplete-recovered-e2e';
const STAGE05_INCOMPLETE_RUN = {
  ...STAGE05_RUN,
  id: STAGE05_INCOMPLETE_RUN_ID,
  researchId: 'job-stage05-incomplete',
  targetCountry: 'Spain',
  qualificationVersion: 'contact-discovery-v3.1',
  policyVersion: 'contact-discovery-v3-policy-v1',
  promptVersion: 'contact-discovery-v3-prompt-v1',
  inputFingerprint: 'stage05-incomplete-e2e',
  companyCount: 63,
  processedCount: 63,
  acceptedCount: 46,
  excludedCount: 17,
  technicalFailureCount: 23,
  usage: {
    ...STAGE05_RUN.usage,
    firecrawlRequests: 159,
    firecrawlRateLimitResponses: 28,
    firecrawlRetries: 23,
    firecrawlWaitMs: 380_000,
    firecrawlRecoveredRequests: 0,
    firecrawlRateLimitFailures: 23,
    firecrawlCooldownUntil: 0,
  },
  startedAt: '2026-12-15T14:44:57.000Z',
  completedAt: '2026-12-15T14:47:24.000Z',
  publishedAt: null,
  error:
    'Contact Discovery is incomplete: unresolved technical failures remain.',
  incomplete: true,
};
const STAGE05_INCOMPLETE_RUNNING_RUN = {
  ...STAGE05_INCOMPLETE_RUN,
  id: STAGE05_INCOMPLETE_RECOVERED_RUN_ID,
  status: 'RUNNING',
  completedAt: null,
  publishedAt: null,
  error: null,
  incomplete: false,
};
const STAGE05_INCOMPLETE_COMPLETED_RUN = {
  ...STAGE05_INCOMPLETE_RUNNING_RUN,
  status: 'COMPLETED',
  companyCount: 63,
  processedCount: 63,
  acceptedCount: 63,
  excludedCount: 0,
  technicalFailureCount: 0,
  usage: {
    ...STAGE05_INCOMPLETE_RUNNING_RUN.usage,
    firecrawlRateLimitFailures: 0,
  },
  startedAt: '2026-12-15T15:00:00.000Z',
  completedAt: '2026-12-15T15:02:00.000Z',
  publishedAt: '2026-12-15T15:02:00.000Z',
};
const STAGE05_INCOMPLETE_RECOVERED_RESULTS = STAGE05_V3_RERUN_RESULTS.map(
  (row, index) => ({
    ...row,
    id: `stage05-incomplete-recovered-result-${index}`,
    runId: STAGE05_INCOMPLETE_RECOVERED_RUN_ID,
    source: {
      ...row.source,
      researchId: 'job-stage05-incomplete',
    },
  }),
);

const STAGE05_WAITING_RUN_ID = 'run-stage05-waiting-e2e';
const STAGE05_WAITING_RUN = {
  ...STAGE05_RUN,
  id: STAGE05_WAITING_RUN_ID,
  researchId: 'job-stage05-waiting',
  status: 'RUNNING',
  companyCount: 63,
  processedCount: 40,
  acceptedCount: 30,
  excludedCount: 10,
  technicalFailureCount: 0,
  usage: {
    ...STAGE05_RUN.usage,
    firecrawlRequests: 120,
    firecrawlRateLimitResponses: 5,
    firecrawlRetries: 5,
    firecrawlWaitMs: 60_000,
    firecrawlRecoveredRequests: 5,
    firecrawlCooldownUntil: 0,
  },
  startedAt: '2026-12-15T15:10:00.000Z',
  completedAt: null,
  publishedAt: null,
};

let stage05IncompleteRecovery = {
  stage: 'INCOMPLETE',
  polls: 0,
};

/**
 * Prepared recipient queue for `job-profiles`.
 *
 * These entries mirror what the real deterministic selection produces from
 * `STAGE05_RESULTS`: the sales mailbox wins for Alpha, the partner mailbox never
 * enters the queue, and the excluded Delta company is absent. Totals are global;
 * `totalItems` reflects only the current search.
 */
const INITIAL_RECIPIENT_QUEUE_ITEMS = [
  {
    id: 'recipient-alpha',
    companyName: 'Alpha Sauna OÜ',
    domain: 'alpha-sauna.test',
    primaryEmail: 'sales@alpha-sauna.test',
    effectiveEmail: 'sales@alpha-sauna.test',
    effectiveEmailSource: 'PREPARED',
    alternativeEmails: ['info@alpha-sauna.test'],
    selectionReason: 'SALES_DEPARTMENT',
    status: 'PREPARED',
    skipReason: null,
    lastAttemptAt: null,
    createdAt: '2026-11-21T09:31:00.000Z',
    updatedAt: '2026-11-21T09:31:00.000Z',
  },
  {
    id: 'recipient-beta',
    companyName: null,
    domain: 'beta-wood.test',
    primaryEmail: 'hello@beta-wood.test',
    effectiveEmail: 'hello@beta-wood.test',
    effectiveEmailSource: 'PREPARED',
    alternativeEmails: [],
    selectionReason: 'GENERAL_MAILBOX',
    status: 'PREPARED',
    skipReason: null,
    lastAttemptAt: null,
    createdAt: '2026-11-21T09:31:00.000Z',
    updatedAt: '2026-11-21T09:31:00.000Z',
  },
  {
    id: 'recipient-gamma',
    companyName: 'Gamma Heat GmbH',
    domain: 'gamma-heat.test',
    primaryEmail: 'team@gamma-heat.test',
    effectiveEmail: 'team@gamma-heat.test',
    effectiveEmailSource: 'PREPARED',
    alternativeEmails: [],
    selectionReason: 'GENERAL_MAILBOX',
    status: 'PREPARED',
    skipReason: null,
    lastAttemptAt: null,
    createdAt: '2026-11-21T09:31:00.000Z',
    updatedAt: '2026-11-21T09:31:00.000Z',
  },
];

/** Mutable copy; `POST /__reset` restores it between tests. */
let recipientQueueItems = structuredClone(INITIAL_RECIPIENT_QUEUE_ITEMS);

const firstContactExecutions = new Map();
const firstContactReadinessOverrides = new Map();
const firstContactCoverageOverrides = new Map();
const firstContactNewerPublications = new Map();
const firstContactReplyOverrides = new Map();
const recipientCheckStates = new Map();
let recipientCheckSequence = 0;
const contactDiscoveryReruns = new Map();
const suppressions = [];
let suppressionSequence = 0;

function recipientQueuePayload(researchId, searchParams) {
  if (researchId !== 'job-profiles') {
    return {
      publication: null,
      prepared: false,
      frozen: false,
      newerPublication: null,
      totals: {
        retainedCompanies: 0,
        preparedRecipients: 0,
        alternativeContacts: 0,
      },
      items: [],
      page: 1,
      pageSize: 25,
      totalItems: 0,
    };
  }

  const query = (searchParams.get('q') ?? '').trim().toLowerCase();
  const page = Math.max(
    1,
    Number.parseInt(searchParams.get('page') ?? '1', 10) || 1,
  );
  const pageSize = Math.max(
    1,
    Number.parseInt(searchParams.get('pageSize') ?? '25', 10) || 25,
  );
  const filtered =
    query === ''
      ? recipientQueueItems
      : recipientQueueItems.filter((item) =>
          [item.companyName ?? '', item.domain, item.primaryEmail]
            .join(' ')
            .toLowerCase()
            .includes(query),
        );
  const start = (page - 1) * pageSize;
  const frozen = firstContactExecutions.has(researchId);

  return {
    publication: {
      runId: STAGE05_RUN_ID,
      publishedAt: STAGE05_RUN.publishedAt,
    },
    prepared: true,
    frozen,
    newerPublication: frozen
      ? (firstContactNewerPublications.get(researchId) ?? null)
      : null,
    totals: {
      retainedCompanies: 3,
      preparedRecipients: 3,
      alternativeContacts: 1,
    },
    items: filtered.slice(start, start + pageSize),
    page,
    pageSize,
    totalItems: filtered.length,
  };
}

function completeRecipientCheck(state) {
  const now = new Date().toISOString();
  const sourceItems =
    state.researchId === 'job-profiles' ? recipientQueueItems : [];
  let previouslyContacted = 0;
  let otherExcluded = 0;
  let eligible = 0;
  let notChecked = 0;
  const items = sourceItems.map((item, index) => {
    if (['SENT', 'UNCERTAIN', 'SENDING'].includes(item.status)) {
      notChecked += 1;
      return {
        recipientId: item.id,
        category: 'NOT_CHECKED',
        decision: null,
        skipReason: null,
      };
    }

    if (index === 1) {
      previouslyContacted += 1;
      return {
        recipientId: item.id,
        category: 'PREVIOUSLY_CONTACTED',
        decision: 'SAME_SUBJECT',
        skipReason: 'PREVIOUSLY_CONTACTED',
      };
    }

    if (index === 2) {
      otherExcluded += 1;
      return {
        recipientId: item.id,
        category: 'OTHER_EXCLUDED',
        decision: 'SUPPRESSED',
        skipReason: 'SUPPRESSED',
      };
    }

    eligible += 1;
    return {
      recipientId: item.id,
      category: 'ELIGIBLE',
      decision: 'NO_EVIDENCE',
      skipReason: null,
    };
  });

  state.status = 'COMPLETED';
  state.completedAt = now;
  state.lastProgressAt = now;
  state.lastCheckedAt = now;
  state.processedCount = state.totalCount;
  state.summary = {
    prepared: state.totalCount,
    checked: state.totalCount - notChecked,
    previouslyContacted,
    otherExcluded,
    eligible,
    notChecked,
  };
  state.items = items;
  return state;
}

function advanceRecipientCheck(researchId) {
  const state = recipientCheckStates.get(researchId);

  if (state === undefined || state.status !== 'RUNNING') return state ?? null;

  state.processedCount = Math.min(state.totalCount, state.processedCount + 1);
  state.lastProgressAt = new Date().toISOString();

  if (state.processedCount >= state.totalCount) {
    completeRecipientCheck(state);
  }

  return state;
}

function firstContactCounts(researchId) {
  const counts = {
    PREPARED: 0,
    ELIGIBLE: 0,
    SENDING: 0,
    SENT: 0,
    SKIPPED: 0,
    FAILED: 0,
    UNCERTAIN: 0,
  };

  if (researchId === 'job-profiles') {
    for (const item of recipientQueueItems) counts[item.status] += 1;
  }

  return counts;
}

function firstContactCoverage() {
  return {
    complete: true,
    failureCode: null,
    accounts: [
      {
        emailAccountId: 'email-account-e2e',
        emailAddress: 'sales@example.test',
        enabled: true,
        status: 'IDLE',
        sentFolderFound: true,
        sentInitialSyncCompleted: true,
        lastSuccessAt: '2026-11-29T06:00:00.000Z',
        failureCode: null,
      },
    ],
  };
}

function firstContactReadiness(researchId) {
  const overrides = firstContactReadinessOverrides.get(researchId) ?? {};
  const accountId = researchCommunication.get(researchId) ?? null;
  const account =
    accountId === null ? null : (emailAccounts.get(accountId) ?? null);
  const initialEmail = researchInitialEmail.get(researchId) ?? null;
  const reasons = [];

  if (accountId === null) {
    reasons.push('EMAIL_ACCOUNT_NOT_ASSIGNED');
  } else if (account === null) {
    reasons.push('EMAIL_ACCOUNT_UNAVAILABLE');
  } else {
    if (!account.enabled) reasons.push('EMAIL_ACCOUNT_UNAVAILABLE');
    if (account.smtpVerificationStatus !== 'VERIFIED') {
      reasons.push('SMTP_NOT_VERIFIED');
    }
  }

  if (initialEmail === null) reasons.push('COMMUNICATION_NOT_CONFIGURED');
  if (researchId !== 'job-profiles') reasons.push('QUEUE_NOT_PREPARED');

  const policyConfigured = overrides.policyConfigured !== false;
  if (!policyConfigured) reasons.push('POLICY_NOT_CONFIGURED');

  const execution = firstContactExecutions.get(researchId) ?? null;
  if (
    execution !== null &&
    ['SCHEDULED', 'PREFLIGHT', 'RUNNING', 'PAUSED'].includes(execution.status)
  ) {
    reasons.push('EXECUTION_ACTIVE');
  }

  return {
    researchCompleted: true,
    publishedRunId: researchId === 'job-profiles' ? STAGE05_RUN_ID : null,
    recipientsPrepared: researchId === 'job-profiles',
    recipientCount:
      researchId === 'job-profiles' ? recipientQueueItems.length : 0,
    account:
      account === null
        ? null
        : {
            id: account.id,
            name: account.name,
            emailAddress: account.emailAddress,
            enabled: account.enabled,
            smtpVerificationStatus: account.smtpVerificationStatus,
          },
    initialEmailConfigured: initialEmail !== null,
    attachmentCount: (researchAttachments.get(researchId) ?? []).length,
    policyConfigured,
    blockingReasons: reasons,
    ...overrides,
  };
}

function firstContactState(researchId) {
  return {
    execution: firstContactExecutions.get(researchId) ?? null,
    counts: firstContactCounts(researchId),
    readiness: firstContactReadiness(researchId),
    suppressionCount: suppressions.length,
    coverage:
      firstContactCoverageOverrides.get(researchId) ?? firstContactCoverage(),
    replies: firstContactReplyOverrides.get(researchId) ?? emptyReplies(),
  };
}

function emptyReplies() {
  return {
    summary: {
      total: 0,
      repliedCompanies: 0,
      interested: 0,
      questions: 0,
      negative: 0,
      autoReplies: 0,
      optOuts: 0,
      other: 0,
      pending: 0,
      failed: 0,
    },
    items: [],
  };
}

function firstContactExecution(overrides = {}) {
  const now = new Date().toISOString();

  return {
    id: 'first-contact-e2e',
    status: 'SCHEDULED',
    startMode: 'NOW',
    scheduledAt: now,
    intervalMinutes: 5,
    policyVersion: 'first-contact-v1',
    coverageSnapshot: null,
    coverageAcknowledgedAt: now,
    inputFingerprint: 'first-contact-e2e',
    preflightCompletedAt: null,
    historyRefreshedAt: null,
    startedAt: null,
    lastProgressAt: null,
    nextSendAt: null,
    stoppedAt: null,
    completedAt: null,
    failureCode: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function firstContactStartError(message) {
  return {
    statusCode: 409,
    message,
    error: 'Conflict',
  };
}

const STATIC_JOBS = {
  'job-done': job({
    status: 'COMPLETED',
    result: 'Company discovery finished: 12 companies, 9 with a domain.',
  }),
  'job-failed': job({
    id: 'job-failed',
    country: 'Hungary',
    status: 'FAILED',
    error: 'Company discovery failed: upstream timeout.',
  }),
  ...RESULT_JOBS,
};

/** Jobs that advance on every read. */
const dynamicJobs = {
  'job-complete': { calls: 0, productId: 'p-abachi', country: 'Lithuania' },
  'job-progress': {
    calls: 0,
    productId: 'p-abachi',
    country: 'Lithuania',
    createdAt: new Date(Date.now() - 125_000).toISOString(),
  },
  'job-fails-run': { calls: 0, productId: 'p-abachi', country: 'Hungary' },
  'job-vanishes': { calls: 0, productId: 'p-abachi', country: 'Lithuania' },
};

const createdProducts = new Map();

/** Settings the mock API serves; `value` is what the real API would store. */
const SETTINGS = {
  'research.pageCollection.resultsPerQuery': 20,
  'communication.mailboxSync.frequencyPerDay': 2,
};

const SETTINGS_GROUPS = [
  {
    key: 'research.pageCollection',
    label: 'Page collection',
    description:
      'Search and triage behaviour of stage 02 for new research runs.',
    items: [
      {
        key: 'research.pageCollection.resultsPerQuery',
        label: 'Results per query',
        description:
          'How many search results stage 02 requests per query per provider.',
        type: 'integer',
        default: 20,
        min: 1,
        max: 50,
      },
    ],
  },
  {
    key: 'communication.mailboxSync',
    label: 'Mailbox synchronization',
    description:
      'Automatic mailbox checks shared by every enabled email account.',
    items: [
      {
        key: 'communication.mailboxSync.frequencyPerDay',
        label: 'Checks per day',
        description:
          'Automatic mailbox checks per day for every enabled account: 1 = once daily, 2 = twice daily (default).',
        type: 'integer',
        default: 2,
        min: 1,
        max: 2,
      },
    ],
  },
];

function settingsPayload() {
  return {
    groups: SETTINGS_GROUPS.map((group) => ({
      ...group,
      items: group.items.map((item) => ({
        ...item,
        value: SETTINGS[item.key] ?? item.default,
      })),
    })),
  };
}

/**
 * Email accounts for the SDR-004 scenarios. Passwords are never stored or
 * served here: only the `*PasswordConfigured` flags exist, mirroring the API.
 */
const emailAccounts = new Map();
let emailAccountSequence = 0;

/**
 * Synthetic mailbox-synchronization state for the SDR-011.4 scenarios.
 * `POST /__mailbox-sync` seeds a state; `POST check-mail` starts a deterministic
 * two-poll progression. No IMAP, message content or credential is involved.
 */
const mailboxSyncStates = new Map();

function defaultMailboxSyncState(accountId) {
  return {
    accountId,
    status: 'NOT_SYNCED',
    running: false,
    advance: false,
    pollCount: 0,
    lastSuccessAt: null,
    lastAttemptAt: null,
    nextScheduledAt: null,
    due: true,
    lastRunImported: 0,
    totals: { total: 0, inbound: 0, outbound: 0 },
    folders: [],
    failureCode: null,
  };
}

function mailboxSyncStateFor(accountId) {
  let state = mailboxSyncStates.get(accountId);

  if (state === undefined) {
    state = defaultMailboxSyncState(accountId);
    mailboxSyncStates.set(accountId, state);
  }

  return state;
}

function mailboxSyncPayload(accountId) {
  const account = emailAccounts.get(accountId);

  if (account === undefined) return null;

  const state = mailboxSyncStateFor(accountId);

  return {
    accountId,
    enabled: account.enabled,
    status: state.status,
    running: state.running,
    lastSuccessAt: state.lastSuccessAt,
    lastAttemptAt: state.lastAttemptAt,
    nextScheduledAt: state.nextScheduledAt,
    due: state.due,
    lastRunImported: state.lastRunImported,
    totals: state.totals,
    folders: state.folders,
    failureCode: state.failureCode,
  };
}

function completeSyntheticCheck(accountId) {
  const state = mailboxSyncStateFor(accountId);
  const now = new Date();
  const next = new Date(now.getTime() + 12 * 60 * 60 * 1000);

  state.status = 'IDLE';
  state.running = false;
  state.advance = false;
  state.pollCount = 0;
  state.lastSuccessAt = now.toISOString();
  state.lastAttemptAt = now.toISOString();
  state.nextScheduledAt = next.toISOString();
  state.due = false;
  state.lastRunImported = 12;
  state.totals = { total: 12, inbound: 3, outbound: 9 };
  state.folders = [
    {
      role: 'INBOX',
      importedCount: 3,
      lastUid: '2',
      uidNext: '3',
      initialSyncCompleted: true,
    },
    {
      role: 'SENT',
      importedCount: 9,
      lastUid: '8',
      uidNext: '9',
      initialSyncCompleted: true,
    },
  ];
}

function advanceSyntheticMailboxCheck(accountId) {
  const state = mailboxSyncStateFor(accountId);

  if (state.status !== 'RUNNING' || !state.running || !state.advance) {
    return;
  }

  state.pollCount += 1;

  if (state.pollCount === 1) {
    state.lastRunImported = 6;
    state.totals = { total: 6, inbound: 2, outbound: 4 };
  } else {
    completeSyntheticCheck(accountId);
  }
}

function startSyntheticMailboxCheck(accountId) {
  const state = mailboxSyncStateFor(accountId);

  if (state.running) {
    return { status: 'ALREADY_RUNNING', startedAt: new Date().toISOString() };
  }

  const now = new Date().toISOString();
  state.status = 'RUNNING';
  state.running = true;
  state.advance = true;
  state.pollCount = 0;
  state.lastRunImported = 0;
  state.lastAttemptAt = now;
  state.nextScheduledAt = null;
  state.due = false;
  state.failureCode = null;

  return { status: 'STARTED', startedAt: now };
}

function communicationOverviewPayload() {
  const metrics = new Map([
    [
      'job-many',
      {
        emailsSent: 10,
        repliedCompanies: 1,
        interestedCompanies: 1,
        communicationStarted: true,
      },
    ],
    [
      'job-profiles',
      {
        emailsSent: 2,
        repliedCompanies: 0,
        interestedCompanies: 0,
        communicationStarted: true,
      },
    ],
  ]);
  const jobs = Object.values(STATIC_JOBS).filter(
    (job) => job.id !== 'job-stage05-v3',
  );
  const researches = jobs.map((job) => ({
    researchId: job.id,
    ...(metrics.get(job.id) ?? {
      emailsSent: 0,
      repliedCompanies: 0,
      interestedCompanies: 0,
      communicationStarted: false,
    }),
  }));

  const enabledAccounts = [...emailAccounts.values()].filter(
    (account) => account.enabled,
  );
  const mailboxes = enabledAccounts.map((account) => {
    advanceSyntheticMailboxCheck(account.id);
    const state = mailboxSyncStateFor(account.id);

    return {
      emailAccountId: account.id,
      emailAddress: account.emailAddress,
      status: state.status,
      running: state.running,
      lastSuccessAt: state.lastSuccessAt,
      failureCode: state.failureCode,
    };
  });
  const successTimes = mailboxes
    .map((mailbox) => mailbox.lastSuccessAt)
    .filter((value) => value !== null);
  const lastCheckAt =
    successTimes.length === 0
      ? null
      : successTimes.reduce((latest, value) =>
          Date.parse(value) > Date.parse(latest) ? value : latest,
        );
  const allCheckedAt =
    mailboxes.length > 0 && successTimes.length === mailboxes.length
      ? successTimes.reduce((earliest, value) =>
          Date.parse(value) < Date.parse(earliest) ? value : earliest,
        )
      : null;

  return {
    summary: {
      emailsSent: researches.reduce(
        (total, research) => total + research.emailsSent,
        0,
      ),
      repliedCompanies: researches.reduce(
        (total, research) => total + research.repliedCompanies,
        0,
      ),
      interestedCompanies: researches.reduce(
        (total, research) => total + research.interestedCompanies,
        0,
      ),
    },
    researches,
    mailboxes,
    lastCheckAt,
    allCheckedAt,
    checkTimesDiffer: new Set(successTimes).size > 1,
  };
}

/**
 * Research-to-email-account assignments for the SDR-008 scenarios.
 *
 * The real API stores these in `research_communication_settings`; the mock keeps
 * the same shape in memory. An id that is not in `emailAccounts` simulates a
 * stale assignment left by an external deletion, which the real foreign key
 * prevents but which the UI must still render safely.
 */
const researchCommunication = new Map();

/** Owner-authored initial emails for the SDR-009 scenarios. */
const researchInitialEmail = new Map();

/**
 * Research-owned initial-email attachments for the SDR-010 scenarios.
 *
 * Only metadata is stored: the synthetic bytes never leave this process and no
 * endpoint returns them, exactly like the real API. The limits mirror the API
 * defaults so the rendered hints and server-side validation agree.
 */
const researchAttachments = new Map();
let attachmentSequence = 0;

const ATTACHMENT_LIMITS = {
  maxFileBytes: 10 * 1024 * 1024,
  maxAttachments: 5,
  maxTotalBytes: 25 * 1024 * 1024,
};

const EMPTY_SIGNATURE = {
  name: null,
  companyName: null,
  phone: null,
  website: null,
  whatsapp: null,
  text: null,
};

/** Flat wire field -> signature member. */
const SIGNATURE_FIELDS = {
  signatureName: 'name',
  signatureCompany: 'companyName',
  signaturePhone: 'phone',
  signatureWebsite: 'website',
  signatureWhatsapp: 'whatsapp',
  signatureText: 'text',
};

function signatureField(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function signatureFromBody(body) {
  return Object.fromEntries(
    Object.entries(SIGNATURE_FIELDS).map(([field, member]) => [
      member,
      signatureField(body[field]),
    ]),
  );
}

const EMAIL_ACCOUNT_FIELDS = [
  'name',
  'senderName',
  'emailAddress',
  'enabled',
  'smtpHost',
  'smtpPort',
  'smtpSecurity',
  'smtpUsername',
  'imapHost',
  'imapPort',
  'imapSecurity',
  'imapUsername',
];

function emailAccount(overrides) {
  return {
    id: 'email-account-1',
    name: 'Outreach mailbox',
    senderName: 'Sales Team',
    emailAddress: 'sales@example.test',
    enabled: true,
    smtpHost: 'smtp.example.test',
    smtpPort: 587,
    smtpSecurity: 'STARTTLS',
    smtpUsername: 'smtp-user',
    smtpPasswordConfigured: true,
    imapHost: 'imap.example.test',
    imapPort: 993,
    imapSecurity: 'TLS',
    imapUsername: 'imap-user',
    imapPasswordConfigured: true,
    smtpVerificationStatus: 'NOT_TESTED',
    smtpLastCheckedAt: null,
    smtpVerificationFailureCode: null,
    imapVerificationStatus: 'NOT_TESTED',
    imapLastCheckedAt: null,
    imapVerificationFailureCode: null,
    signature: { ...EMPTY_SIGNATURE },
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

function createEmailAccount(body) {
  emailAccountSequence += 1;
  const now = new Date().toISOString();
  const created = emailAccount({
    id: `email-account-${emailAccountSequence}`,
    ...Object.fromEntries(
      EMAIL_ACCOUNT_FIELDS.filter((field) => Object.hasOwn(body, field)).map(
        (field) => [field, body[field]],
      ),
    ),
    signature: signatureFromBody(body),
    smtpPasswordConfigured:
      typeof body.smtpPassword === 'string' && body.smtpPassword !== '',
    imapPasswordConfigured:
      typeof body.imapPassword === 'string' && body.imapPassword !== '',
    createdAt: now,
    updatedAt: now,
  });

  emailAccounts.set(created.id, created);

  return created;
}

function updateEmailAccount(existing, body) {
  const updated = { ...existing, updatedAt: new Date().toISOString() };
  const smtpConnectionChanged = connectionSettingsChanged(
    existing,
    body,
    'smtp',
  );
  const imapConnectionChanged = connectionSettingsChanged(
    existing,
    body,
    'imap',
  );

  for (const field of EMAIL_ACCOUNT_FIELDS) {
    if (Object.hasOwn(body, field)) {
      updated[field] = body[field];
    }
  }

  // A signature field present in the body replaces that member; an absent one
  // keeps the stored value. A blank value clears it to null, like the API.
  for (const [field, member] of Object.entries(SIGNATURE_FIELDS)) {
    if (Object.hasOwn(body, field)) {
      updated.signature = {
        ...updated.signature,
        [member]: signatureField(body[field]),
      };
    }
  }

  if (typeof body.smtpPassword === 'string' && body.smtpPassword !== '') {
    updated.smtpPasswordConfigured = true;
  }

  if (typeof body.imapPassword === 'string' && body.imapPassword !== '') {
    updated.imapPasswordConfigured = true;
  }

  // A protocol configuration change invalidates only that protocol's result,
  // exactly like the API. An empty password field changes nothing.
  if (smtpConnectionChanged) {
    updated.smtpVerificationStatus = 'NOT_TESTED';
    updated.smtpLastCheckedAt = null;
    updated.smtpVerificationFailureCode = null;
  }

  if (imapConnectionChanged) {
    updated.imapVerificationStatus = 'NOT_TESTED';
    updated.imapLastCheckedAt = null;
    updated.imapVerificationFailureCode = null;
  }

  emailAccounts.set(updated.id, updated);

  return updated;
}

function connectionSettingsChanged(existing, body, prefix) {
  const fields = [
    `${prefix}Host`,
    `${prefix}Port`,
    `${prefix}Security`,
    `${prefix}Username`,
  ];
  const fieldChanged = fields.some(
    (field) => Object.hasOwn(body, field) && body[field] !== existing[field],
  );
  const passwordChanged =
    typeof body[`${prefix}Password`] === 'string' &&
    body[`${prefix}Password`] !== '';

  return fieldChanged || passwordChanged;
}

const CONNECTION_TEST_DELAY_MS = Number(
  process.env.MOCK_CONNECTION_TEST_DELAY_MS ?? 600,
);
const TEST_EMAIL_DELAY_MS = Number(process.env.MOCK_TEST_EMAIL_DELAY_MS ?? 500);
const ALLOWED_TEST_PORTS = { SMTP: [465, 587], IMAP: [993, 143] };

/** Deterministic verification outcome used by the rendered scenarios. */
function connectionOutcome(account, protocol) {
  const prefix = protocol === 'SMTP' ? 'smtp' : 'imap';
  const host = String(account[`${prefix}Host`] ?? '');
  const port = account[`${prefix}Port`];

  if (!ALLOWED_TEST_PORTS[protocol].includes(port)) {
    return { status: 'FAILED', failureCode: 'INVALID_CONFIGURATION' };
  }

  if (host.includes('fail')) {
    return { status: 'FAILED', failureCode: 'AUTHENTICATION_FAILED' };
  }

  if (host.includes('timeout')) {
    return { status: 'FAILED', failureCode: 'CONNECTION_TIMEOUT' };
  }

  if (host.includes('unsafe')) {
    return { status: 'FAILED', failureCode: 'UNSAFE_DESTINATION' };
  }

  return { status: 'VERIFIED', failureCode: null };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readRawBody(request) {
  return new Promise((resolve) => {
    const chunks = [];

    request.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    request.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function decodeHeader(value) {
  if (typeof value !== 'string') return '';

  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function attachmentsPayload(researchId) {
  return {
    limits: { ...ATTACHMENT_LIMITS },
    items: researchAttachments.get(researchId) ?? [],
  };
}

/**
 * Mirrors the API's attachment validation for the rendered scenarios. The
 * stored row carries metadata only; the synthetic bytes are discarded here
 * exactly as the real API never returns them.
 */
function createAttachment(researchId, { filename, mimeType, content }) {
  const trimmed = filename.trim();

  if (trimmed === '') {
    return { status: 400, error: 'An attachment file name is required.' };
  }

  if (trimmed.length > 200) {
    return {
      status: 400,
      error: 'An attachment file name must be at most 200 characters.',
    };
  }

  if (
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return { status: 400, error: 'The attachment file name is invalid.' };
  }

  if (content.length === 0) {
    return { status: 400, error: 'The attachment is empty.' };
  }

  if (content.length > ATTACHMENT_LIMITS.maxFileBytes) {
    return { status: 413, error: 'An attachment must be at most 10.0 MB.' };
  }

  const current = researchAttachments.get(researchId) ?? [];

  if (current.length >= ATTACHMENT_LIMITS.maxAttachments) {
    return {
      status: 400,
      error: 'A research can have at most 5 attachments.',
    };
  }

  const total = current.reduce((sum, row) => sum + row.sizeBytes, 0);

  if (total + content.length > ATTACHMENT_LIMITS.maxTotalBytes) {
    return {
      status: 413,
      error: 'The attachments of one research must total at most 25.0 MB.',
    };
  }

  attachmentSequence += 1;
  const mediaType = (mimeType ?? '').trim();
  const row = {
    id: `attachment-${attachmentSequence}`,
    filename: trimmed,
    mimeType:
      mediaType !== '' &&
      /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(
        mediaType,
      )
        ? mediaType.toLowerCase()
        : 'application/octet-stream',
    sizeBytes: content.length,
    sha256: createHash('sha256').update(content).digest('hex'),
    createdAt: new Date().toISOString(),
  };

  researchAttachments.set(researchId, [...current, row]);

  return { row };
}

function stage05RerunRun(cycle) {
  return {
    ...STAGE05_V3_RUN,
    id: `${STAGE05_V3_RERUN_RUN_ID}-${cycle}`,
    researchId: 'job-stage05-v3',
    status: 'RUNNING',
    trigger: 'MANUAL',
    inputFingerprint: `stage05-v3-rerun-${cycle}`,
    companyCount: 2,
    processedCount: 0,
    acceptedCount: 0,
    excludedCount: 0,
    technicalFailureCount: 0,
    startedAt: new Date().toISOString(),
    completedAt: null,
    publishedAt: null,
    supersededAt: null,
    error: null,
  };
}

function stage05RerunEligibility(researchId) {
  if (researchId === 'job-stage05-v3') {
    const state = contactDiscoveryReruns.get(researchId);
    const active =
      state !== undefined && state.run.status !== 'COMPLETED'
        ? state.run.id
        : null;
    const publishedRunId =
      state !== undefined && state.run.status === 'COMPLETED'
        ? state.run.id
        : STAGE05_V3_RUN_ID;

    return {
      eligible: active === null,
      candidateCount: 2,
      blockingReasons: active === null ? [] : ['CONTACT_DISCOVERY_ACTIVE'],
      activeRunId: active,
      publishedRunId,
    };
  }

  if (researchId === 'job-stage05-running') {
    return {
      eligible: false,
      candidateCount: SYNTHETIC_COMPANIES.length,
      blockingReasons: ['PUBLISHED_RUN_MISSING', 'CONTACT_DISCOVERY_ACTIVE'],
      activeRunId: STAGE05_RUNNING.id,
      publishedRunId: null,
    };
  }

  if (researchId === 'job-profiles') {
    return {
      eligible: false,
      candidateCount: 0,
      blockingReasons: ['RESEARCH_CANDIDATES_INVALID'],
      activeRunId: null,
      publishedRunId: STAGE05_RUN_ID,
    };
  }

  if (researchId === 'job-stage05-incomplete') {
    const active =
      stage05IncompleteRecovery.stage === 'RUNNING'
        ? STAGE05_INCOMPLETE_RECOVERED_RUN_ID
        : null;
    const publishedRunId =
      stage05IncompleteRecovery.stage === 'COMPLETED'
        ? STAGE05_INCOMPLETE_RECOVERED_RUN_ID
        : STAGE05_V3_RUN_ID;

    return {
      eligible: active === null,
      candidateCount: 63,
      blockingReasons: active === null ? [] : ['CONTACT_DISCOVERY_ACTIVE'],
      activeRunId: active,
      publishedRunId,
    };
  }

  if (researchId === 'job-stage05-waiting') {
    return {
      eligible: false,
      candidateCount: 63,
      blockingReasons: ['CONTACT_DISCOVERY_ACTIVE'],
      activeRunId: STAGE05_WAITING_RUN_ID,
      publishedRunId: STAGE05_V3_RUN_ID,
    };
  }

  return null;
}

function stage05WaitingRun() {
  return {
    ...STAGE05_WAITING_RUN,
    usage: {
      ...STAGE05_WAITING_RUN.usage,
      firecrawlCooldownUntil: Date.now() + 18_000,
    },
  };
}

function stage05IncompleteLatest() {
  if (stage05IncompleteRecovery.stage === 'INCOMPLETE') {
    return STAGE05_INCOMPLETE_RUN;
  }
  if (stage05IncompleteRecovery.stage === 'RUNNING') {
    stage05IncompleteRecovery.polls += 1;
    if (stage05IncompleteRecovery.polls >= 2) {
      stage05IncompleteRecovery.stage = 'COMPLETED';
      return STAGE05_INCOMPLETE_COMPLETED_RUN;
    }
    return STAGE05_INCOMPLETE_RUNNING_RUN;
  }
  return STAGE05_INCOMPLETE_COMPLETED_RUN;
}

function stage05IncompletePublished() {
  return stage05IncompleteRecovery.stage === 'COMPLETED'
    ? STAGE05_INCOMPLETE_COMPLETED_RUN
    : STAGE05_V3_RUN;
}

function advanceStage05Rerun(researchId) {
  const state = contactDiscoveryReruns.get(researchId);
  if (state === undefined || state.run.status === 'COMPLETED') {
    return state?.run ?? null;
  }

  const processed = Math.min(
    state.run.processedCount + 1,
    state.run.companyCount,
  );
  const completed = processed >= state.run.companyCount;
  state.run = {
    ...state.run,
    processedCount: processed,
    acceptedCount: completed ? state.run.companyCount : 0,
    status: completed ? 'COMPLETED' : 'RUNNING',
    completedAt: completed ? new Date().toISOString() : null,
    publishedAt: completed ? new Date().toISOString() : null,
  };
  return state.run;
}

function startStage05Rerun(researchId, idempotencyKey) {
  const existing = contactDiscoveryReruns.get(researchId);

  if (existing !== undefined) {
    if (existing.run.status !== 'COMPLETED') {
      return existing.run;
    }
    if (existing.idempotencyKey === idempotencyKey) {
      return existing.run;
    }
  }

  const cycle = (existing?.cycle ?? 0) + 1;
  const run = stage05RerunRun(cycle);
  contactDiscoveryReruns.set(researchId, { run, cycle, idempotencyKey });
  return run;
}

function reset() {
  for (const state of Object.values(dynamicJobs)) {
    state.calls = 0;
  }

  createdProducts.clear();
  emailAccounts.clear();
  emailAccountSequence = 0;
  mailboxSyncStates.clear();
  researchCommunication.clear();
  researchInitialEmail.clear();
  researchAttachments.clear();
  firstContactExecutions.clear();
  firstContactReadinessOverrides.clear();
  firstContactCoverageOverrides.clear();
  firstContactNewerPublications.clear();
  firstContactReplyOverrides.clear();
  recipientCheckStates.clear();
  recipientCheckSequence = 0;
  contactDiscoveryReruns.clear();
  stage05IncompleteRecovery = { stage: 'INCOMPLETE', polls: 0 };
  suppressions.length = 0;
  suppressionSequence = 0;
  recipientQueueItems = structuredClone(INITIAL_RECIPIENT_QUEUE_ITEMS);
  attachmentSequence = 0;
  SETTINGS['research.pageCollection.resultsPerQuery'] = 20;
  SETTINGS['communication.mailboxSync.frequencyPerDay'] = 2;
}

function send(response, status, payload) {
  const body = JSON.stringify(payload);

  response.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  response.end(body);
}

function notFound(response, message) {
  send(response, 404, { statusCode: 404, message, error: 'Not Found' });
}

function readBody(request) {
  return new Promise((resolve) => {
    let raw = '';

    request.on('data', (chunk) => {
      raw += chunk;
    });
    request.on('end', () => {
      try {
        resolve(raw === '' ? {} : JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
  });
}

function allProducts() {
  return [...PRODUCTS, ...createdProducts.values()];
}

function findProduct(id) {
  return allProducts().find((item) => item.id === id);
}

function advance(id) {
  const state = dynamicJobs[id];

  if (state === undefined) {
    return null;
  }

  state.calls += 1;
  const updatedAt = new Date().toISOString();
  const common = {
    id,
    productId: state.productId,
    country: state.country,
    createdAt: state.createdAt ?? CREATED_AT,
    updatedAt,
  };

  if (id === 'job-progress') {
    if (state.calls <= 2) {
      return job({
        ...common,
        commercialContext: 'Synthetic cladding category.',
        openaiResponseId: 'resp_progress',
        status: 'RUNNING',
        searchCount: state.calls * 3,
      });
    }

    return job({
      ...common,
      commercialContext: 'Synthetic cladding category.',
      openaiResponseId: 'resp_progress',
      status: 'COMPLETED',
      searchCount: 47,
      result: V2_RESULT,
    });
  }

  if (id === 'job-complete') {
    if (state.calls <= 1) {
      return job({ ...common, status: 'QUEUED' });
    }

    if (state.calls === 2) {
      return job({
        ...common,
        status: 'RUNNING',
        stage: 'product-identification',
      });
    }

    return job({
      ...common,
      status: 'COMPLETED',
      result: 'Company discovery finished: 12 companies, 9 with a domain.',
    });
  }

  if (state.calls <= 1) {
    return job({
      ...common,
      status: 'RUNNING',
      stage: 'product-identification',
    });
  }

  return job({
    ...common,
    status: 'FAILED',
    error: 'Company discovery failed: upstream timeout.',
  });
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  const path = url.pathname;
  const method = request.method ?? 'GET';

  if (method === 'POST' && path === '/__reset') {
    reset();
    return send(response, 200, { ok: true });
  }

  if (method === 'POST' && path === '/__mailbox-sync') {
    const body = await readBody(request);
    const accountId = String(body.accountId ?? '');

    if (!emailAccounts.has(accountId)) {
      return notFound(response, 'Email account not found');
    }

    const state = {
      ...defaultMailboxSyncState(accountId),
      ...body,
      accountId,
      advance: body.advance === true,
    };

    mailboxSyncStates.set(accountId, state);
    return send(response, 200, { ok: true });
  }

  if (method === 'GET' && path === '/health') {
    return send(response, 200, { status: 'ok' });
  }

  if (method === 'GET' && path === '/settings') {
    return send(response, 200, settingsPayload());
  }

  if (method === 'PATCH' && path === '/settings') {
    const body = await readBody(request);
    const updates = body.updates;

    if (
      updates === null ||
      typeof updates !== 'object' ||
      Array.isArray(updates)
    ) {
      return send(response, 400, {
        statusCode: 400,
        message: ['updates must be an object'],
        error: 'Bad Request',
      });
    }

    const errors = [];
    const next = { ...SETTINGS };
    const ranges = {
      'research.pageCollection.resultsPerQuery': { min: 1, max: 50 },
      'communication.mailboxSync.frequencyPerDay': { min: 1, max: 2 },
    };

    for (const [key, value] of Object.entries(updates)) {
      const range = ranges[key];

      if (range === undefined) {
        errors.push(`Unknown setting key: ${key}`);
        continue;
      }

      if (
        typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < range.min ||
        value > range.max
      ) {
        errors.push(
          `Invalid value for ${key}: expected an integer between ${range.min} and ${range.max}`,
        );
        continue;
      }

      next[key] = value;
    }

    if (errors.length > 0) {
      return send(response, 400, {
        statusCode: 400,
        message: errors,
        error: 'Bad Request',
      });
    }

    Object.assign(SETTINGS, next);

    return send(response, 200, settingsPayload());
  }

  if (method === 'GET' && path === '/email-accounts') {
    return send(response, 200, [...emailAccounts.values()]);
  }

  const mailboxSyncMatch = /^\/email-accounts\/([^/]+)\/mailbox-sync$/.exec(
    path,
  );

  if (mailboxSyncMatch !== null && method === 'GET') {
    const id = decodeURIComponent(mailboxSyncMatch[1]);
    const payload = mailboxSyncPayload(id);

    if (payload === null) {
      return notFound(response, 'Email account not found');
    }

    advanceSyntheticMailboxCheck(id);

    return send(response, 200, mailboxSyncPayload(id));
  }

  const checkMailMatch = /^\/email-accounts\/([^/]+)\/check-mail$/.exec(path);

  if (checkMailMatch !== null && method === 'POST') {
    const id = decodeURIComponent(checkMailMatch[1]);
    const account = emailAccounts.get(id);

    if (account === undefined) {
      return notFound(response, 'Email account not found');
    }

    if (!account.enabled) {
      return send(response, 409, {
        statusCode: 409,
        message: 'Disabled email accounts cannot be synchronized.',
        error: 'Conflict',
      });
    }

    const started = startSyntheticMailboxCheck(id);

    if (started.status === 'ALREADY_RUNNING') {
      return send(response, 409, {
        statusCode: 409,
        message: 'Mailbox synchronization is already running.',
        error: 'Conflict',
      });
    }

    return send(response, 202, {
      status: 'STARTED',
      startedAt: started.startedAt,
    });
  }

  if (method === 'POST' && path === '/email-accounts') {
    const body = await readBody(request);

    // Deterministic failure path for the "API failure feedback" scenario.
    if (String(body.emailAddress ?? '').endsWith('@reject.test')) {
      return send(response, 422, {
        statusCode: 422,
        message: 'The mailbox provider refused this account.',
        error: 'Unprocessable Entity',
      });
    }

    return send(response, 201, createEmailAccount(body));
  }

  const connectionTestMatch =
    /^\/email-accounts\/([^/]+)\/test-(smtp|imap)$/.exec(path);

  if (connectionTestMatch !== null && method === 'POST') {
    const id = decodeURIComponent(connectionTestMatch[1]);
    const protocol = connectionTestMatch[2] === 'smtp' ? 'SMTP' : 'IMAP';
    const found = emailAccounts.get(id);

    if (found === undefined) {
      return notFound(response, 'Email account not found');
    }

    if (!found.enabled) {
      return send(response, 409, {
        statusCode: 409,
        message: 'Disabled email accounts cannot be tested.',
        error: 'Conflict',
      });
    }

    if (CONNECTION_TEST_DELAY_MS > 0) {
      await delay(CONNECTION_TEST_DELAY_MS);
    }

    // SMTP and IMAP are tested concurrently. Re-read the current account after
    // the delay and merge only this protocol's verification fields: a complete
    // snapshot taken before the delay would overwrite the other protocol's
    // fresh result.
    const current = emailAccounts.get(id);

    if (current === undefined) {
      return notFound(response, 'Email account not found');
    }

    const outcome = connectionOutcome(current, protocol);
    const now = new Date().toISOString();
    const prefix = protocol === 'SMTP' ? 'smtp' : 'imap';
    const updated = {
      ...current,
      [`${prefix}VerificationStatus`]: outcome.status,
      [`${prefix}LastCheckedAt`]: now,
      [`${prefix}VerificationFailureCode`]: outcome.failureCode,
      updatedAt: now,
    };

    emailAccounts.set(id, updated);

    return send(response, 200, {
      accountId: id,
      protocol,
      result: outcome.status,
      failureCode: outcome.failureCode,
      lastCheckedAt: now,
      account: updated,
    });
  }

  const emailAccountMatch = /^\/email-accounts\/([^/]+)$/.exec(path);

  if (emailAccountMatch !== null) {
    const id = decodeURIComponent(emailAccountMatch[1]);
    const found = emailAccounts.get(id);

    if (found === undefined) {
      return notFound(response, 'Email account not found');
    }

    if (method === 'GET') {
      return send(response, 200, found);
    }

    if (method === 'PATCH') {
      const body = await readBody(request);

      return send(response, 200, updateEmailAccount(found, body));
    }
  }

  if (method === 'GET' && path === '/products') {
    return send(response, 200, allProducts());
  }

  if (method === 'POST' && path === '/products') {
    const body = await readBody(request);
    const created = product({
      id: 'p-created',
      name: String(body.name ?? 'Created product'),
      description: String(body.description ?? ''),
      commercialContext: String(body.commercialContext ?? ''),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    createdProducts.set(created.id, created);
    return send(response, 201, created);
  }

  const productMatch = /^\/products\/([^/]+)$/.exec(path);

  if (productMatch !== null) {
    const found = findProduct(decodeURIComponent(productMatch[1]));

    if (found === undefined) {
      return notFound(response, 'Product not found');
    }

    if (method === 'GET') {
      return send(response, 200, found);
    }

    if (method === 'PATCH') {
      const body = await readBody(request);
      const updated = {
        ...found,
        name: String(body.name ?? found.name),
        description: String(body.description ?? found.description),
        commercialContext: String(
          body.commercialContext ?? found.commercialContext,
        ),
        updatedAt: new Date().toISOString(),
      };
      createdProducts.set(updated.id, updated);
      return send(response, 200, updated);
    }
  }

  const communicationMatch = /^\/research\/([^/]+)\/communication$/.exec(path);

  if (communicationMatch !== null && method === 'GET') {
    const id = decodeURIComponent(communicationMatch[1]);

    return send(response, 200, {
      emailAccountId: researchCommunication.get(id) ?? null,
      initialEmail: researchInitialEmail.get(id) ?? null,
    });
  }

  const initialEmailMatch =
    /^\/research\/([^/]+)\/communication\/initial-email$/.exec(path);

  if (initialEmailMatch !== null && method === 'PATCH') {
    const id = decodeURIComponent(initialEmailMatch[1]);
    const body = await readBody(request);
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const message = typeof body.body === 'string' ? body.body.trim() : '';

    if (subject === '' || message === '') {
      return send(response, 400, {
        statusCode: 400,
        message: ['The initial email subject and message are required.'],
        error: 'Bad Request',
      });
    }
    if (subject.length > 300 || message.length > 20000) {
      return send(response, 400, {
        statusCode: 400,
        message: ['The initial email is too long.'],
        error: 'Bad Request',
      });
    }

    const saved = { subject, body: message };
    researchInitialEmail.set(id, saved);

    return send(response, 200, saved);
  }

  const recipientQueuePrepareMatch =
    /^\/research\/([^/]+)\/communication\/recipient-queue\/prepare$/.exec(path);

  if (recipientQueuePrepareMatch !== null && method === 'POST') {
    const id = decodeURIComponent(recipientQueuePrepareMatch[1]);

    return send(
      response,
      200,
      recipientQueuePayload(id, new URLSearchParams()),
    );
  }

  const recipientQueueMatch =
    /^\/research\/([^/]+)\/communication\/recipient-queue$/.exec(path);

  if (recipientQueueMatch !== null && method === 'GET') {
    const id = decodeURIComponent(recipientQueueMatch[1]);

    return send(response, 200, recipientQueuePayload(id, url.searchParams));
  }

  const attachmentsMatch =
    /^\/research\/([^/]+)\/communication\/attachments$/.exec(path);

  if (attachmentsMatch !== null) {
    const id = decodeURIComponent(attachmentsMatch[1]);

    if (method === 'GET') {
      return send(response, 200, attachmentsPayload(id));
    }

    if (method === 'POST') {
      // The file is the request body; its metadata travels in headers.
      const content = await readRawBody(request);
      const outcome = createAttachment(id, {
        filename: decodeHeader(request.headers['x-attachment-filename']),
        mimeType: decodeHeader(request.headers['x-attachment-mime-type']),
        content,
      });

      if (outcome.error !== undefined) {
        return send(response, outcome.status, {
          statusCode: outcome.status,
          message: outcome.error,
          error: outcome.status === 413 ? 'Payload Too Large' : 'Bad Request',
        });
      }

      return send(response, 201, outcome.row);
    }
  }

  const attachmentDeleteMatch =
    /^\/research\/([^/]+)\/communication\/attachments\/([^/]+)$/.exec(path);

  if (attachmentDeleteMatch !== null && method === 'DELETE') {
    const researchId = decodeURIComponent(attachmentDeleteMatch[1]);
    const attachmentId = decodeURIComponent(attachmentDeleteMatch[2]);
    const current = researchAttachments.get(researchId) ?? [];

    if (!current.some((row) => row.id === attachmentId)) {
      return notFound(response, 'Attachment not found');
    }

    researchAttachments.set(
      researchId,
      current.filter((row) => row.id !== attachmentId),
    );

    return send(response, 200, { removed: true });
  }

  const testEmailMatch =
    /^\/research\/([^/]+)\/communication\/test-email$/.exec(path);

  if (testEmailMatch !== null && method === 'POST') {
    const body = await readBody(request);
    const recipient =
      typeof body.recipient === 'string' ? body.recipient.trim() : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      return send(response, 400, {
        statusCode: 400,
        message: ['recipient must be an email address'],
        error: 'Bad Request',
      });
    }

    if (TEST_EMAIL_DELAY_MS > 0) {
      await delay(TEST_EMAIL_DELAY_MS);
    }

    const completedAt = new Date().toISOString();

    if (recipient === 'fail@example.test') {
      return send(response, 201, {
        outcome: 'FAILED',
        recipient,
        failureCode: 'SMTP_REJECTED',
        message: 'The mail server rejected the test message (SMTP 550).',
        uncertain: false,
        recorded: true,
        completedAt,
      });
    }

    if (recipient === 'uncertain@example.test') {
      return send(response, 201, {
        outcome: 'FAILED',
        recipient,
        failureCode: 'SMTP_ACCEPTANCE_UNCERTAIN',
        message:
          'The mail server did not confirm acceptance. The message may or may not have been delivered; check the mailbox before sending another test.',
        uncertain: true,
        recorded: true,
        completedAt,
      });
    }

    return send(response, 201, {
      outcome: 'SENT',
      recipient,
      recorded: true,
      completedAt,
    });
  }

  const communicationEmailAccountMatch =
    /^\/research\/([^/]+)\/communication\/email-account$/.exec(path);

  if (communicationEmailAccountMatch !== null && method === 'PATCH') {
    const id = decodeURIComponent(communicationEmailAccountMatch[1]);
    const body = await readBody(request);

    if (!Object.hasOwn(body, 'emailAccountId')) {
      return send(response, 400, {
        statusCode: 400,
        message: ['emailAccountId must be a string or null'],
        error: 'Bad Request',
      });
    }

    const emailAccountId = body.emailAccountId;

    if (emailAccountId !== null) {
      if (typeof emailAccountId !== 'string' || emailAccountId === '') {
        return send(response, 400, {
          statusCode: 400,
          message: ['emailAccountId must be a string or null'],
          error: 'Bad Request',
        });
      }

      const found = emailAccounts.get(emailAccountId);

      if (found !== undefined && !found.enabled) {
        return send(response, 409, {
          statusCode: 409,
          message: 'Only enabled email accounts can be assigned',
          error: 'Conflict',
        });
      }
    }

    researchCommunication.set(id, emailAccountId);

    return send(response, 200, { emailAccountId });
  }

  const firstContactActionMatch =
    /^\/research\/([^/]+)\/first-contact\/(start|pause|resume|cancel)$/.exec(
      path,
    );

  if (firstContactActionMatch !== null && method === 'POST') {
    const researchId = decodeURIComponent(firstContactActionMatch[1]);
    const action = firstContactActionMatch[2];
    const body = action === 'start' ? await readBody(request) : {};
    const now = new Date().toISOString();

    if (action === 'start') {
      const readiness = firstContactReadiness(researchId);
      const blocking = readiness.blockingReasons.filter(
        (reason) => reason !== 'EXECUTION_ACTIVE',
      );

      if (blocking.length > 0) {
        return send(
          response,
          409,
          firstContactStartError(
            'The execution is not ready to start; resolve the blocking readiness conditions.',
          ),
        );
      }

      const intervalMinutes = body.intervalMinutes;

      if (
        !Number.isInteger(intervalMinutes) ||
        intervalMinutes < 1 ||
        intervalMinutes > 120
      ) {
        return send(response, 400, {
          statusCode: 400,
          message: ['intervalMinutes must be an integer between 1 and 120'],
          error: 'Bad Request',
        });
      }

      if (body.acknowledgeCoverage !== true) {
        return send(response, 400, {
          statusCode: 400,
          message: ['The coverage acknowledgement is required'],
          error: 'Bad Request',
        });
      }

      if (body.mode === 'SCHEDULED') {
        const scheduledAt = Date.parse(String(body.scheduledAt ?? ''));

        if (Number.isNaN(scheduledAt) || scheduledAt <= Date.now()) {
          return send(response, 400, {
            statusCode: 400,
            message: ['The scheduled start must be in the future'],
            error: 'Bad Request',
          });
        }

        firstContactExecutions.set(
          researchId,
          firstContactExecution({
            status: 'SCHEDULED',
            startMode: 'SCHEDULED',
            scheduledAt: new Date(scheduledAt).toISOString(),
            intervalMinutes,
            coverageAcknowledgedAt: now,
          }),
        );
      } else {
        firstContactExecutions.set(
          researchId,
          firstContactExecution({
            status: 'RUNNING',
            startMode: 'NOW',
            scheduledAt: now,
            intervalMinutes,
            coverageAcknowledgedAt: now,
            preflightCompletedAt: now,
            historyRefreshedAt: now,
            startedAt: now,
            lastProgressAt: now,
            nextSendAt: now,
          }),
        );

        for (const item of recipientQueueItems) {
          if (item.status === 'PREPARED') item.status = 'ELIGIBLE';
        }
      }

      return send(response, 200, firstContactState(researchId));
    }

    const execution = firstContactExecutions.get(researchId);

    if (execution === undefined) {
      return notFound(response, 'First-contact execution not found');
    }

    if (action === 'pause') {
      execution.status = 'PAUSED';
      execution.stoppedAt = now;
    } else if (action === 'resume') {
      execution.status =
        execution.preflightCompletedAt === null ? 'SCHEDULED' : 'RUNNING';
      execution.stoppedAt = null;

      if (execution.status === 'RUNNING') {
        execution.nextSendAt = now;
      }
    } else {
      execution.status = 'CANCELLED';
      execution.stoppedAt = now;
      execution.nextSendAt = null;

      for (const item of recipientQueueItems) {
        if (item.status === 'ELIGIBLE' || item.status === 'SENDING') {
          item.status = 'PREPARED';
        }
      }
    }

    execution.updatedAt = now;

    return send(response, 200, firstContactState(researchId));
  }

  const recipientCheckMatch =
    /^\/research\/([^/]+)\/first-contact\/check-recipients$/.exec(path);

  if (recipientCheckMatch !== null && method === 'GET') {
    const researchId = decodeURIComponent(recipientCheckMatch[1]);
    const state = advanceRecipientCheck(researchId);

    return send(response, 200, { check: state ?? null });
  }

  if (recipientCheckMatch !== null && method === 'POST') {
    const researchId = decodeURIComponent(recipientCheckMatch[1]);
    const now = new Date().toISOString();
    const totalCount =
      researchId === 'job-profiles' ? recipientQueueItems.length : 0;
    const state = {
      id: `recipient-check-${(recipientCheckSequence += 1)}`,
      researchId,
      status: 'RUNNING',
      startedAt: now,
      completedAt: null,
      lastProgressAt: now,
      processedCount: 0,
      totalCount,
      stale: false,
      lastCheckedAt: null,
      failureCode: null,
      summary: null,
      items: [],
    };

    if (totalCount === 0) completeRecipientCheck(state);

    recipientCheckStates.set(researchId, state);

    return send(response, 202, { check: state });
  }

  if (method === 'POST' && path === '/__recipient-check') {
    const body = await readBody(request);
    const researchId = String(body.researchId ?? 'job-profiles');

    if (body.check === null) {
      recipientCheckStates.delete(researchId);
    } else if (body.check !== undefined) {
      recipientCheckStates.set(researchId, body.check);
    }

    return send(response, 200, {
      check: recipientCheckStates.get(researchId) ?? null,
    });
  }

  const firstContactMatch = /^\/research\/([^/]+)\/first-contact$/.exec(path);

  if (firstContactMatch !== null && method === 'GET') {
    const researchId = decodeURIComponent(firstContactMatch[1]);

    return send(response, 200, firstContactState(researchId));
  }

  if (method === 'POST' && path === '/__first-contact') {
    const body = await readBody(request);
    const researchId = String(body.researchId ?? 'job-profiles');

    if (Object.hasOwn(body, 'execution')) {
      if (body.execution === null) {
        firstContactExecutions.delete(researchId);
      } else {
        firstContactExecutions.set(
          researchId,
          firstContactExecution(body.execution ?? {}),
        );
      }
    }

    if (body.readiness !== undefined) {
      firstContactReadinessOverrides.set(researchId, body.readiness ?? {});
    }

    if (body.coverage !== undefined) {
      if (body.coverage === null) {
        firstContactCoverageOverrides.delete(researchId);
      } else {
        firstContactCoverageOverrides.set(researchId, body.coverage);
      }
    }

    if (body.newerPublication !== undefined) {
      if (body.newerPublication === null) {
        firstContactNewerPublications.delete(researchId);
      } else {
        firstContactNewerPublications.set(researchId, body.newerPublication);
      }
    }

    if (body.replies !== undefined) {
      if (body.replies === null) {
        firstContactReplyOverrides.delete(researchId);
      } else {
        firstContactReplyOverrides.set(researchId, body.replies);
      }
    }

    if (Array.isArray(body.queueStatuses)) {
      for (const change of body.queueStatuses) {
        const item = recipientQueueItems.find(
          (candidate) => candidate.id === change.id,
        );

        if (item === undefined) continue;

        item.status = String(change.status ?? item.status);
        item.skipReason = change.skipReason ?? null;
        item.lastAttemptAt = change.lastAttemptAt ?? null;
        item.updatedAt = new Date().toISOString();
      }
    }

    return send(response, 200, firstContactState(researchId));
  }

  if (method === 'GET' && path === '/communication/overview') {
    return send(response, 200, communicationOverviewPayload());
  }

  if (method === 'POST' && path === '/communication/check-mailboxes') {
    const startedAt = new Date().toISOString();
    const accounts = [...emailAccounts.values()]
      .filter((account) => account.enabled)
      .map((account) => {
        const started = startSyntheticMailboxCheck(account.id);

        return {
          emailAccountId: account.id,
          emailAddress: account.emailAddress,
          status: started.status === 'STARTED' ? 'STARTED' : 'ALREADY_RUNNING',
        };
      });

    return send(response, 202, { startedAt, accounts });
  }

  if (path === '/communication-suppressions') {
    if (method === 'GET') {
      return send(response, 200, suppressions);
    }

    if (method === 'POST') {
      const body = await readBody(request);
      const scope = body.scope;
      const value =
        typeof body.value === 'string' ? body.value.trim().toLowerCase() : '';

      if (scope !== 'EMAIL' && scope !== 'DOMAIN') {
        return send(response, 400, {
          statusCode: 400,
          message: ['scope must be EMAIL or DOMAIN'],
          error: 'Bad Request',
        });
      }

      if (value.length < 3 || value.length > 320) {
        return send(response, 400, {
          statusCode: 400,
          message: ['value must be an email address or a domain'],
          error: 'Bad Request',
        });
      }

      if (
        scope === 'DOMAIN' &&
        ['gmail.com', 'outlook.com', 'yahoo.com', 'hotmail.com'].includes(value)
      ) {
        return send(response, 400, {
          statusCode: 400,
          message: [
            'A public mailbox provider domain cannot be suppressed globally; suppress the exact address instead.',
          ],
          error: 'Bad Request',
        });
      }

      if (scope === 'EMAIL' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        return send(response, 400, {
          statusCode: 400,
          message: ['Enter a valid email address.'],
          error: 'Bad Request',
        });
      }

      const existing = suppressions.find(
        (row) => row.scope === scope && row.value === value,
      );

      if (existing !== undefined) {
        return send(response, 200, existing);
      }

      suppressionSequence += 1;

      const row = {
        id: `suppression-${suppressionSequence}`,
        scope,
        value,
        reason: 'MANUAL',
        note:
          typeof body.note === 'string' && body.note.trim() !== ''
            ? body.note.trim()
            : null,
        sourceMessageId: null,
        createdAt: new Date().toISOString(),
      };

      suppressions.push(row);

      return send(response, 201, row);
    }
  }

  const suppressionDeleteMatch = /^\/communication-suppressions\/([^/]+)$/.exec(
    path,
  );

  if (suppressionDeleteMatch !== null && method === 'DELETE') {
    const id = decodeURIComponent(suppressionDeleteMatch[1]);
    const index = suppressions.findIndex((row) => row.id === id);

    if (index === -1) {
      return notFound(response, 'Suppression not found');
    }

    suppressions.splice(index, 1);

    return send(response, 200, { removed: true });
  }

  if (method === 'GET' && path === '/research') {
    // The V3 fixture is reached by id; omit it from the general list so the
    // existing list-count scenarios keep their dedicated synthetic dataset.
    return send(
      response,
      200,
      Object.values(STATIC_JOBS).filter((item) => item.id !== 'job-stage05-v3'),
    );
  }

  if (method === 'POST' && path === '/research') {
    const body = await readBody(request);
    const id = body.country === 'Hungary' ? 'job-fails-run' : 'job-complete';

    dynamicJobs[id].calls = 0;

    return send(response, 202, { jobId: id, status: 'QUEUED' });
  }

  const resumeMatch = /^\/research\/([^/]+)\/resume$/.exec(path);

  if (resumeMatch !== null && method === 'POST') {
    const id = decodeURIComponent(resumeMatch[1]);
    const state = dynamicJobs[id];

    if (state === undefined) {
      return send(response, 409, {
        statusCode: 409,
        message: 'Research is already completed.',
        error: 'Conflict',
      });
    }

    state.calls = 0;

    return send(response, 202, { jobId: id, status: 'RUNNING' });
  }

  const stage05LatestMatch = /^\/research\/([^/]+)\/lead-qualification$/.exec(
    path,
  );

  if (stage05LatestMatch !== null && method === 'GET') {
    const id = decodeURIComponent(stage05LatestMatch[1]);
    if (id === 'job-profiles') return send(response, 200, STAGE05_RUN);
    if (id === 'job-stage05-v3') {
      return send(
        response,
        200,
        advanceStage05Rerun('job-stage05-v3') ?? STAGE05_V3_RUN,
      );
    }
    if (id === 'job-stage05-incomplete') {
      return send(response, 200, stage05IncompleteLatest());
    }
    if (id === 'job-stage05-waiting') {
      return send(response, 200, stage05WaitingRun());
    }
    if (id === 'job-stage05-running')
      return send(response, 200, STAGE05_RUNNING);
    return notFound(response, 'No Stage 05 result exists for this research.');
  }

  const stage05PublishedMatch =
    /^\/research\/([^/]+)\/lead-qualification\/published$/.exec(path);

  if (stage05PublishedMatch !== null && method === 'GET') {
    const id = decodeURIComponent(stage05PublishedMatch[1]);
    if (id === 'job-profiles') return send(response, 200, STAGE05_RUN);
    if (id === 'job-stage05-v3') {
      const state = contactDiscoveryReruns.get('job-stage05-v3');
      return send(
        response,
        200,
        state !== undefined && state.run.status === 'COMPLETED'
          ? state.run
          : STAGE05_V3_RUN,
      );
    }
    if (id === 'job-stage05-incomplete') {
      return send(response, 200, stage05IncompletePublished());
    }
    if (id === 'job-stage05-waiting') {
      return send(response, 200, STAGE05_V3_RUN);
    }
    return notFound(response, 'No published Stage 05 result exists.');
  }

  const stage05ResultsMatch =
    /^\/lead-qualification-runs\/([^/]+)\/results$/.exec(path);

  if (stage05ResultsMatch !== null && method === 'GET') {
    const runId = decodeURIComponent(stage05ResultsMatch[1]);
    const rerunMatch = runId.startsWith(`${STAGE05_V3_RERUN_RUN_ID}-`);
    const incompleteRecovered = runId === STAGE05_INCOMPLETE_RECOVERED_RUN_ID;
    if (
      runId !== STAGE05_RUN_ID &&
      runId !== STAGE05_V3_RUN_ID &&
      !rerunMatch &&
      !incompleteRecovered
    ) {
      return notFound(response, 'Run not found.');
    }
    const decision = url.searchParams.get('decision') ?? 'ACCEPTED';
    const rows = incompleteRecovered
      ? STAGE05_INCOMPLETE_RECOVERED_RESULTS
      : rerunMatch
        ? STAGE05_V3_RERUN_RESULTS.map((row) => ({ ...row, runId }))
        : runId === STAGE05_V3_RUN_ID
          ? STAGE05_V3_RESULTS
          : STAGE05_RESULTS;
    return send(response, 200, {
      items: rows.filter((item) => item.decision === decision),
      nextCursor: null,
    });
  }

  const contactDiscoveryResumeMatch =
    /^\/lead-qualification-runs\/([^/]+)\/resume$/.exec(path);

  if (contactDiscoveryResumeMatch !== null && method === 'POST') {
    const runId = decodeURIComponent(contactDiscoveryResumeMatch[1]);
    if (runId !== STAGE05_INCOMPLETE_RUN_ID) {
      return notFound(response, 'Run not found.');
    }
    if (stage05IncompleteRecovery.stage !== 'INCOMPLETE') {
      return send(response, 409, {
        statusCode: 409,
        message: 'The Contact Discovery run cannot be resumed.',
        error: 'Conflict',
      });
    }

    stage05IncompleteRecovery = { stage: 'RUNNING', polls: 0 };
    return send(response, 202, STAGE05_INCOMPLETE_RUNNING_RUN);
  }

  const contactDiscoveryRerunMatch =
    /^\/research\/([^/]+)\/contact-discovery\/rerun$/.exec(path);

  if (contactDiscoveryRerunMatch !== null) {
    const id = decodeURIComponent(contactDiscoveryRerunMatch[1]);
    const eligibility = stage05RerunEligibility(id);
    if (eligibility === null) {
      return notFound(response, 'Research not found.');
    }

    if (method === 'GET') {
      return send(response, 200, eligibility);
    }

    if (method === 'POST') {
      if (id !== 'job-stage05-v3' || !eligibility.eligible) {
        return send(response, 409, {
          statusCode: 409,
          message: eligibility.eligible
            ? 'Contact Discovery rerun is unavailable for this fixture.'
            : 'Contact Discovery cannot be rerun now.',
          error: 'Conflict',
        });
      }

      const body = await readBody(request);
      const run = startStage05Rerun(
        id,
        typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '',
      );
      return send(response, 202, run);
    }
  }

  const researchMatch = /^\/research\/([^/]+)$/.exec(path);

  if (researchMatch !== null && method === 'GET') {
    const id = decodeURIComponent(researchMatch[1]);

    if (id === 'job-stage05-running') {
      return send(response, 200, STAGE05_RUNNING_JOB);
    }
    if (id === 'job-stage05-incomplete') {
      return send(response, 200, STAGE05_INCOMPLETE_JOB);
    }
    if (id === 'job-stage05-waiting') {
      return send(response, 200, STAGE05_WAITING_JOB);
    }
    if (id === 'job-candidates') {
      return send(response, 200, CANDIDATES_JOB);
    }
    if (Object.hasOwn(STATIC_JOBS, id)) {
      return send(response, 200, STATIC_JOBS[id]);
    }

    // Served once (the server render), then gone: the first browser poll gets a
    // 404, which is exactly the "polling stopped" case the UI must announce.
    if (id === 'job-vanishes') {
      dynamicJobs[id].calls += 1;

      return dynamicJobs[id].calls >= 2
        ? notFound(response, 'Job not found')
        : send(
            response,
            200,
            job({ id, productId: dynamicJobs[id].productId, status: 'QUEUED' }),
          );
    }

    const advanced = advance(id);

    return advanced === null
      ? notFound(response, 'Job not found')
      : send(response, 200, advanced);
  }

  return notFound(response, `No route for ${method} ${path}`);
});

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`mock api listening on http://127.0.0.1:${PORT}\n`);
});
