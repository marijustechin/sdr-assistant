import { describe, expect, it } from 'vitest';

import {
  LeadQualificationInputError,
  parseResearchSource,
} from '../../src/modules/lead-qualification/lead-qualification.input.js';
import { persistedProfile, researchRecord, sourceCompany } from './helpers.js';

const LIMIT = 10_000_000;

describe('SDR-007A Stage 05 input contract', () => {
  it('accepts a versioned completed result and resolves the target code', () => {
    const study = parseResearchSource(
      researchRecord([sourceCompany()]),
      LIMIT,
    );
    expect(study.targetCountry).toBe('Lithuania');
    expect(study.targetCountryCode).toBe('LT');
    expect(study.resultSchemaVersion).toBe(1);
    expect(study.companies).toHaveLength(1);
    expect(study.skippedProfiles).toBe(0);
  });

  it('accepts a supported historical unversioned companies result', () => {
    const record = researchRecord([sourceCompany()]);
    record.result = { companies: [persistedProfile(sourceCompany())] };
    const study = parseResearchSource(record, LIMIT);
    expect(study.resultSchemaVersion).toBeNull();
    expect(study.companies).toHaveLength(1);
  });

  it('accepts a legitimate empty companies array', () => {
    const study = parseResearchSource(researchRecord([]), LIMIT);
    expect(study.companies).toEqual([]);
    expect(study.inputFingerprint).toHaveLength(64);
  });

  it('rejects incomplete research', () => {
    const record = researchRecord([sourceCompany()], { status: 'RUNNING' });
    expect(() => parseResearchSource(record, LIMIT)).toThrowError(
      LeadQualificationInputError,
    );
  });

  it('rejects a missing companies array', () => {
    const record = researchRecord([sourceCompany()]);
    record.result = { schemaVersion: 1 };
    expect(() => parseResearchSource(record, LIMIT)).toThrowError(
      /companies array/,
    );
  });

  it('maps a Research V2 candidate result and keeps the market path', () => {
    const record = researchRecord([]);
    record.result = {
      schemaVersion: 2,
      completedThrough: '01-llm-research',
      summary: 'model text',
      companies: [
        {
          section: 'EXACT_PRODUCT',
          name: 'Alpha UAB',
          website: 'pirtims.lt/lv',
          country: 'Lithuania',
          proposedRelevance: 'EXACT_PRODUCT',
          evidenceUrls: ['https://pirtims.lt/lv/kategorija'],
        },
        {
          name: 'Beta SIA',
          website: 'beta.lv (listed)',
          country: 'Latvia',
          proposedRelevance: 'PRODUCT_CATEGORY',
          evidenceUrls: [],
        },
        {
          name: 'Gamma OÜ',
          website: null,
          country: 'Estonia',
          proposedRelevance: 'POTENTIAL_BUYER',
          evidenceUrls: [],
        },
      ],
    };

    const study = parseResearchSource(record, LIMIT);

    expect(study.resultSchemaVersion).toBe(2);
    expect(study.rawCompanyCount).toBe(3);
    expect(study.skippedProfiles).toBe(0);
    expect(study.companies[0]).toMatchObject({
      domain: 'pirtims.lt',
      websiteUrl: 'https://pirtims.lt/lv',
      proposedRelevance: 'EXACT_PRODUCT',
    });
    expect(study.companies[0]?.sources).toContain('https://pirtims.lt/lv');
    expect(study.companies[1]).toMatchObject({
      domain: 'beta.lv',
      websiteUrl: null,
      proposedRelevance: 'PRODUCT_CATEGORY',
    });
    expect(study.companies[2]).toMatchObject({
      domain: '',
      proposedRelevance: 'UNKNOWN',
    });
    expect(study.companies[2]?.key).toBe('source:2');
  });

  it('counts malformed V2 candidates without discarding valid siblings', () => {
    const record = researchRecord([]);
    record.result = {
      schemaVersion: 2,
      companies: [{ name: 'Alpha UAB', proposedRelevance: 'EXACT_PRODUCT' }, { website: 'broken.test' }],
    };

    const study = parseResearchSource(record, LIMIT);

    expect(study.companies).toHaveLength(1);
    expect(study.invalidProfiles).toHaveLength(1);
    expect(study.rawCompanyCount).toBe(2);
  });

  it('derives owner domains from the assigned sender and ignores free mail', () => {
    const record = researchRecord([]);
    record.result = { schemaVersion: 2, companies: [] };
    record.emailAccountAddress = 'sales@premiumtimberhub.eu';
    const withCompany = parseResearchSource(record, LIMIT);
    expect(withCompany.ownerDomains).toEqual(['premiumtimberhub.eu']);

    record.emailAccountAddress = 'owner@gmail.com';
    const withFreeMail = parseResearchSource(record, LIMIT);
    expect(withFreeMail.ownerDomains).toEqual([]);
  });

  it('keeps the legacy unversioned result behaviour', () => {
    const record = researchRecord([sourceCompany()]);
    const study = parseResearchSource(record, LIMIT);
    expect(study.resultSchemaVersion).toBe(1);
    expect(study.ownerDomains).toEqual([]);
    expect(study.commercialContext).toBe('');
  });

  it('skips one malformed profile without discarding valid ones', () => {
    const record = researchRecord([sourceCompany()]);
    record.result = {
      schemaVersion: 1,
      companies: [persistedProfile(sourceCompany()), { domain: 'broken.test' }],
    };
    const study = parseResearchSource(record, LIMIT);
    expect(study.companies).toHaveLength(1);
    expect(study.skippedProfiles).toBe(1);
  });

  it('accounts for malformed profiles explicitly without discarding valid siblings', () => {
    const record = researchRecord([]);
    record.result = {
      schemaVersion: 1,
      companies: [{ domain: 'broken.test' }, { domain: 'also-broken.test' }],
    };
    const study = parseResearchSource(record, LIMIT);
    expect(study.companies).toEqual([]);
    expect(study.invalidProfiles).toHaveLength(2);
    expect(study.rawCompanyCount).toBe(2);
    expect(study.skippedProfiles).toBe(2);
  });

  it('binds the fingerprint to ordered company input and product metadata', () => {
    const alpha = sourceCompany({ sourceIndex: 0, domain: 'alpha.test', key: 'alpha.test' });
    const beta = sourceCompany({ sourceIndex: 1, domain: 'beta.test', key: 'beta.test' });
    const first = parseResearchSource(researchRecord([alpha, beta]), LIMIT);
    const second = parseResearchSource(researchRecord([beta, alpha]), LIMIT);
    expect(first.inputFingerprint).not.toBe(second.inputFingerprint);
    const changed = parseResearchSource(
      researchRecord([{ ...alpha, name: 'Changed UAB' }, beta]),
      LIMIT,
    );
    expect(changed.inputFingerprint).not.toBe(first.inputFingerprint);
    const productChanged = parseResearchSource(
      researchRecord([alpha, beta], { productName: 'Changed product' }),
      LIMIT,
    );
    expect(productChanged.inputFingerprint).not.toBe(first.inputFingerprint);
  });

  it('rejects an over-limit source payload', () => {
    expect(() =>
      parseResearchSource(researchRecord([sourceCompany()]), 10),
    ).toThrowError(/exceeds/);
  });
});
