import { describe, expect, it } from 'vitest';

import {
  deriveContactDiscoveryStatus,
  toSaveResultInput,
} from '../../src/modules/contact-discovery/contact-discovery.result.js';
import type {
  CompanyRunResult,
  ContactDiscoveryResultRecord,
  ResearchSource,
  SourceCompany,
} from '../../src/modules/contact-discovery/contact-discovery.types.js';
import { emptyUsage } from '../../src/modules/contact-discovery/contact-discovery.types.js';

const COMPANY: SourceCompany = {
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
};

const SOURCE: ResearchSource = {
  researchId: 'research-1',
  productName: 'Thermo Abachi Cladding',
  productDescription: 'Sauna cladding',
  commercialContext: 'Wooden cladding',
  targetCountry: 'Latvia',
  summary: 'Alpha — Latvia — exact product',
  companies: [COMPANY],
  resultSchemaVersion: 2,
  inputFingerprint: 'fingerprint',
  ownerDomains: [],
  ownerCompanyNames: [],
};

function companyResult(overrides: Partial<CompanyRunResult> = {}): CompanyRunResult {
  return {
    company: COMPANY,
    commercialFit: 'fit',
    commercialReason: 'Sauna cladding supplier.',
    contacts: [],
    technicalFailure: false,
    error: null,
    pages: [],
    homepage: null,
    exaQueries: [],
    evidenceSources: [],
    usage: emptyUsage(),
    ...overrides,
  };
}

function record(
  result: CompanyRunResult,
  source: ResearchSource = SOURCE,
): ContactDiscoveryResultRecord {
  const input = toSaveResultInput({
    runId: 'run-1',
    source,
    result,
    startedAt: new Date('2026-12-11T10:00:00.000Z'),
    completedAt: new Date('2026-12-11T10:00:01.000Z'),
  });

  return {
    ...input,
    id: 'result-1',
    createdAt: new Date('2026-12-11T10:00:01.000Z'),
    updatedAt: new Date('2026-12-11T10:00:01.000Z'),
  };
}

describe('Contact Discovery V3 result projection', () => {
  it('keeps an established EXACT_PRODUCT company commercially qualified on a technical failure', () => {
    const saved = record(
      companyResult({
        technicalFailure: true,
        commercialFit: 'uncertain',
        error: 'provider unavailable',
      }),
    );
    const status = deriveContactDiscoveryStatus(saved, true);

    expect(saved.decision).toBe('ACCEPTED');
    expect(saved.primaryExclusionReason).toBeNull();
    expect(status).toMatchObject({
      commercialStatus: 'QUALIFIED',
      contactStatus: 'NOT_EVALUATED',
      operationalStatus: 'TECHNICAL_FAILURE',
      communicationReady: false,
    });
  });

  it('trusts EXACT_PRODUCT and PRODUCT_CATEGORY unless evidence shows a mismatch', () => {
    for (const classification of ['EXACT_PRODUCT', 'PRODUCT_CATEGORY']) {
      const fit = record(
        companyResult({
          company: { ...COMPANY, researchClassification: classification },
          commercialFit: 'uncertain',
        }),
      );
      expect(fit.decision).toBe('ACCEPTED');
      expect(deriveContactDiscoveryStatus(fit, true).commercialStatus).toBe(
        'QUALIFIED',
      );

      const mismatch = record(
        companyResult({
          company: { ...COMPANY, researchClassification: classification },
          commercialFit: 'mismatch',
          commercialReason: 'The company sells only industrial chemicals.',
        }),
      );
      expect(mismatch.decision).toBe('EXCLUDED');
      expect(mismatch.primaryExclusionReason).toBe('IRRELEVANT_BUSINESS');
    }
  });

  it('does not turn an UNKNOWN technical failure into a commercial rejection', () => {
    const saved = record(
      companyResult({
        company: { ...COMPANY, researchClassification: 'UNKNOWN' },
        technicalFailure: true,
        commercialFit: 'uncertain',
      }),
    );
    const status = deriveContactDiscoveryStatus(saved, true);

    expect(saved.decision).toBe('EXCLUDED');
    expect(saved.primaryExclusionReason).toBe('PROCESSING_FAILED');
    expect(status.commercialStatus).toBe('UNVERIFIED');
    expect(status.operationalStatus).toBe('TECHNICAL_FAILURE');
  });

  it('excludes only an evidence-backed commercial mismatch', () => {
    const saved = record(
      companyResult({
        commercialFit: 'mismatch',
        commercialReason: 'The company sells only industrial chemicals.',
      }),
    );
    const status = deriveContactDiscoveryStatus(saved, true);

    expect(saved.decision).toBe('EXCLUDED');
    expect(saved.primaryExclusionReason).toBe('IRRELEVANT_BUSINESS');
    expect(status.commercialStatus).toBe('NOT_QUALIFIED');
  });

  it('treats an UNKNOWN mismatch as unverified, not as proven irrelevance', () => {
    const saved = record(
      companyResult({
        company: { ...COMPANY, researchClassification: 'UNKNOWN' },
        commercialFit: 'mismatch',
        commercialReason:
          'The website describes a geodesy company, not a timber business.',
      }),
    );
    const status = deriveContactDiscoveryStatus(saved, true);

    expect(saved.decision).toBe('EXCLUDED');
    expect(saved.primaryExclusionReason).toBe('INSUFFICIENT_EVIDENCE');
    expect(status.commercialStatus).toBe('UNVERIFIED');
  });

  it('excludes the sender own company without a hardcoded customer domain', () => {
    const ownCompany = {
      ...COMPANY,
      key: 'company:0:premiumtimberhub.eu',
      name: 'Premium Timber Hub / Alfasis',
      website: 'https://premiumtimberhub.eu',
      domain: 'premiumtimberhub.eu',
      researchClassification: 'UNKNOWN',
    };
    const saved = record(
      companyResult({
        company: ownCompany,
        contacts: [
          {
            email: 'sales@premiumtimberhub.eu',
            kind: 'sales',
            person: null,
            role: null,
            sourceUrl: 'https://premiumtimberhub.eu/',
            quote: 'sales@premiumtimberhub.eu',
            sourceType: 'first-party',
            belongsToCompany: 'yes',
            confirmed: true,
          },
        ],
      }),
      {
        ...SOURCE,
        companies: [ownCompany],
        ownerDomains: ['premiumtimberhub.eu'],
        ownerCompanyNames: ['premium timber hub'],
      },
    );
    const status = deriveContactDiscoveryStatus(saved, true);

    expect(saved.decision).toBe('EXCLUDED');
    expect(saved.primaryExclusionReason).toBe('OWN_COMPANY');
    expect(saved.metadata.contactDiscovery.communicationBlockers).toContain(
      'OWN_COMPANY',
    );
    expect(status.communicationReady).toBe(false);
  });

  it('does not let a discovered contact establish UNKNOWN commercial fit', () => {
    const saved = record(
      companyResult({
        company: { ...COMPANY, researchClassification: 'UNKNOWN' },
        commercialFit: 'uncertain',
        contacts: [
          {
            email: 'info@alpha.example',
            kind: 'general',
            person: null,
            role: null,
            sourceUrl: 'https://alpha.example/kontakti',
            quote: 'Susisiekite: info@alpha.example.',
            sourceType: 'first-party',
            belongsToCompany: 'yes',
            confirmed: true,
          },
        ],
      }),
    );
    const status = deriveContactDiscoveryStatus(saved, true);

    expect(saved.decision).toBe('EXCLUDED');
    expect(saved.primaryExclusionReason).toBe('INSUFFICIENT_EVIDENCE');
    expect(status.commercialStatus).toBe('UNVERIFIED');
    expect(status.contactStatus).toBe('NOT_EVALUATED');
  });

  it('keeps a company with no contacts commercially qualified', () => {
    const saved = record(companyResult({ contacts: [] }));
    const status = deriveContactDiscoveryStatus(saved, true);

    expect(saved.decision).toBe('ACCEPTED');
    expect(status.commercialStatus).toBe('QUALIFIED');
    expect(status.contactStatus).toBe('NO_VERIFIED_CONTACT');
    expect(status.communicationReady).toBe(false);
  });

  it('marks the company send-ready only with a confirmed contact', () => {
    const saved = record(
      companyResult({
        contacts: [
          {
            email: 'info@alpha.example',
            kind: 'general',
            person: null,
            role: null,
            sourceUrl: 'https://alpha.example/kontakti',
            quote: 'Susisiekite: info@alpha.example.',
            sourceType: 'first-party',
            belongsToCompany: 'yes',
            confirmed: true,
          },
        ],
      }),
    );
    const status = deriveContactDiscoveryStatus(saved, true);

    expect(status.contactStatus).toBe('VERIFIED_CONTACT');
    expect(status.communicationReady).toBe(true);
    expect(saved.contacts.emails[0]).toMatchObject({
      value: 'info@alpha.example',
      ownership: 'usable',
      confirmed: true,
    });
  });

  it('never makes a historical V2 run send-eligible', () => {
    const historical = {
      id: 'result-old',
      runId: 'run-old',
      sourceCompanyIndex: 0,
      sourceCompanyKey: 'company:0:alpha.example',
      domain: 'alpha.example',
      companyName: 'Alpha SIA',
      legalName: null,
      country: 'Latvia',
      profileHash: 'hash-alpha',
      decision: 'ACCEPTED',
      primaryExclusionReason: null,
      exclusionReasons: [],
      technicalFailure: false,
      checks: {},
      contacts: { emails: [], phones: [] },
      evidenceSources: [],
      metadata: {
        contactDiscovery: {
          validation: { contractVersion: 2 },
          emails: [
            { value: 'info@alpha.example', ownership: 'usable' },
          ],
        },
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    } as unknown as ContactDiscoveryResultRecord;

    const status = deriveContactDiscoveryStatus(historical, false);

    expect(status.communicationReady).toBe(false);
    expect(status.communicationBlockers).toContain(
      'SOURCE_VERSION_NOT_VALIDATED',
    );
  });

  it('stores no telephone, address, registration or VAT data', () => {
    const saved = record(companyResult());

    expect(saved.contacts.phones).toEqual([]);
    expect(saved.metadata.contactDiscovery.phones).toEqual([]);
    expect(saved.metadata.contactDiscovery.addresses).toEqual([]);
    expect(saved.metadata.contactDiscovery.registrationIdentifiers).toEqual([]);
    expect(saved.metadata.contactDiscovery.validation.contractVersion).toBe(4);
  });
});
