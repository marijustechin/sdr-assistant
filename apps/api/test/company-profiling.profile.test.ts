import { describe, expect, it } from 'vitest';

import {
  buildCompanyProfile,
  summariseCompanyProfile,
} from '../src/modules/research/stages/04-company-profiling/company-profiling.profile';
import type { FirstCallResult } from '../src/modules/research/stages/04-company-profiling/company-profiling.first-call';
import type {
  CompanyProfilePrice,
  MarketDecision,
} from '../src/modules/research/stages/04-company-profiling/company-profiling.types';

const DOMAIN = 'pvz.lt';
const DELIVERY = 'https://pvz.lt/pristatymas';
const CONTACT = 'https://pvz.lt/kontaktai';
const CATALOG = 'https://pvz.lt/katalogas';
const QUOTE =
  'Jūsų pageidavimu prekes pristatome visoje Lietuvoje, siuntų tarnybos VENIPAK įkainiais.';

const price62: CompanyProfilePrice = {
  amount: 62,
  currency: 'EUR',
  unit: 'm2',
  vatIncluded: null,
  priceType: 'exact',
  variant: 'A rūšis',
  quote: '62,00 €/m²',
  sourceUrl: CATALOG,
};

function market(status: MarketDecision['status'] = 'target'): MarketDecision {
  return {
    status,
    resolvedBy: status === 'unclear' ? 'none' : 'evidence',
    evidence:
      status === 'unclear'
        ? []
        : [
            {
              channel: 'delivery',
              direction: 'allows',
              scope: 'domain',
              appliesTo: ['03-0001', '03-0002', '03-0003', '03-0004'],
              quote: QUOTE,
              sourceUrl: DELIVERY,
            },
          ],
    channels: {
      delivery: status === 'unclear' ? 'unknown' : 'open',
      pickup: 'unknown',
      purchase: 'unknown',
    },
    conflict: false,
  };
}

function afterResult(): FirstCallResult {
  return {
    domain: DOMAIN,
    promptVersion: 'company-profiling-v1',
    model: 'deepseek-flash',
    usage: {
      promptTokens: 500,
      completionTokens: 100,
      totalTokens: 600,
    },
    company: {
      name: 'Pvz UAB',
      legalName: 'UAB Pvz',
      code: '123456789',
      vat: 'LT123456789',
      address: 'Ateities g. 33',
      city: 'Vilnius',
      country: 'Lithuania',
      emails: [
        { value: 'info@pvz.lt', label: 'general', sourceUrl: CONTACT },
        { value: 'sales@pvz.lt', label: 'sales', sourceUrl: CONTACT },
      ],
      phones: [
        {
          value: '+370 600 00000',
          label: 'sales',
          sourceUrl: CONTACT,
        },
        {
          value: '+370 611 11111',
          label: null,
          sourceUrl: CONTACT,
        },
      ],
      contactFormUrl: CONTACT,
      sources: [DELIVERY, CONTACT, CATALOG, DELIVERY],
    },
    offers: [
      {
        id: '03-0001',
        item: 'Termo abachi dailylentės 3D 18x140mm, A rūšis',
        verdict: 'a',
        traits: { material: 'confirmed', treatment: 'confirmed' },
        marketFrom03: 'target',
        sourceUrl: 'https://pvz.lt/3d',
        market: market(),
        prices: [],
      },
      {
        id: '03-0002',
        item: 'Termo abachi dailylentės UTS 15x140mm, A rūšis',
        verdict: 'a',
        traits: { material: 'confirmed', treatment: 'confirmed' },
        marketFrom03: 'target',
        sourceUrl: 'https://pvz.lt/uts',
        market: market(),
        prices: [{ ...price62 }],
      },
      {
        id: '03-0003',
        item: 'Termo abachi dailylentės',
        verdict: 'a',
        traits: { material: 'confirmed', treatment: 'confirmed' },
        marketFrom03: 'target',
        sourceUrl: CATALOG,
        market: market(),
        prices: [{ ...price62 }],
      },
      {
        id: '03-0004',
        item: 'Pirties dailylentės',
        verdict: 'b',
        traits: { material: 'differs', treatment: 'unknown' },
        marketFrom03: 'target',
        sourceUrl: 'https://pvz.lt/pirties',
        market: market(),
        prices: [],
      },
    ],
    nextPage: null,
    dropped: [],
    raw: '',
    notes: null,
  };
}

describe('buildCompanyProfile', () => {
  it('builds one profiled domain with four traceable offers', () => {
    const profile = buildCompanyProfile(afterResult(), {
      usage: {
        first: {
          promptTokens: 1000,
          completionTokens: 200,
          totalTokens: 1200,
        },
        second: {
          promptTokens: 500,
          completionTokens: 100,
          totalTokens: 600,
        },
      },
      fetches: 2,
      durationMs: 1234,
    });

    expect(profile.domain).toBe(DOMAIN);
    expect(profile.registrableDomain).toBe(DOMAIN);
    expect(profile.status).toBe('profiled');

    expect(profile.company.legalName).toBe('UAB Pvz');
    expect(profile.company.code).toBe('123456789');
    expect(profile.company.vat).toBe('LT123456789');
    expect(profile.company.emails.map((email) => email.value)).toEqual([
      'info@pvz.lt',
      'sales@pvz.lt',
    ]);
    expect(profile.company.phones.map((phone) => phone.normalised)).toEqual([
      '+37060000000',
      '+37061111111',
    ]);
    expect(profile.company.contactFormUrl).toBe(CONTACT);
    expect(profile.company.sources).toEqual([DELIVERY, CONTACT, CATALOG]);

    expect(profile.offers.map((offer) => offer.verdict)).toEqual([
      'a',
      'a',
      'a',
      'b',
    ]);
    expect(profile.offers.map((offer) => offer.pageIds[0])).toEqual([
      '03-0001',
      '03-0002',
      '03-0003',
      '03-0004',
    ]);
    expect(profile.offers.every((offer) => offer.market.status === 'target')).toBe(
      true,
    );
    expect(profile.offers[0]?.prices).toEqual([]);
    expect(profile.offers[1]?.prices.map((price) => price.amount)).toEqual([62]);
    expect(profile.offers[2]?.prices.map((price) => price.amount)).toEqual([62]);

    expect(profile.usage).toEqual({
      llmCalls: 2,
      promptTokens: 1500,
      completionTokens: 300,
      fetches: 2,
      fetchCredits: null,
      durationMs: 1234,
    });
  });

  it('counts one call when the second usage is explicitly null', () => {
    const profile = buildCompanyProfile(afterResult(), {
      usage: {
        first: {
          promptTokens: 1000,
          completionTokens: 200,
          totalTokens: 1200,
        },
        second: null,
      },
    });

    expect(profile.usage.llmCalls).toBe(1);
    expect(profile.usage.promptTokens).toBe(1000);
    expect(profile.usage.completionTokens).toBe(200);
  });

  it('shows the shared 62 €/m² once in the company summary but keeps both offer links', () => {
    const profile = buildCompanyProfile(afterResult());
    const summary = summariseCompanyProfile(profile);

    expect(profile.offers[1]?.prices).toHaveLength(1);
    expect(profile.offers[2]?.prices).toHaveLength(1);

    expect(summary.prices).toHaveLength(1);
    expect(summary.prices[0]).toEqual({
      ...price62,
      offerIds: ['03-0002', '03-0003'],
    });
    expect(summary.offers.map((offer) => offer.id)).toEqual([
      '03-0001',
      '03-0002',
      '03-0003',
      '03-0004',
    ]);
    expect(summary.emails).toEqual(['info@pvz.lt', 'sales@pvz.lt']);
    expect(summary.legal.code).toBe('123456789');
  });

  it('restores the catalogue price relation lost by the earlier 04.3 dedupe', () => {
    const after = afterResult();
    after.offers[2]!.prices = [];

    const previous = afterResult();
    const profile = buildCompanyProfile(after, { previous });
    const summary = summariseCompanyProfile(profile);

    expect(profile.offers[2]?.prices.map((price) => price.amount)).toEqual([62]);
    expect(summary.prices).toHaveLength(1);
    expect(summary.prices[0]?.offerIds).toEqual(['03-0002', '03-0003']);
  });

  it('keeps a target domain with a null company name as needs_review', () => {
    const after = afterResult();
    after.company.name = null;
    after.offers = [
      {
        ...after.offers[0]!,
        id: '03-0001',
        item: 'dailylentės pirtims',
        verdict: 'b',
        market: market(),
        prices: [],
      },
      {
        ...after.offers[1]!,
        id: '03-0002',
        item: 'Liepos dailylentės, 14 x 80, A rūšis',
        verdict: 'b',
        market: market(),
        prices: [],
      },
    ];

    const profile = buildCompanyProfile(after);

    expect(profile.status).toBe('needs_review');
    expect(profile.company.name).toBeNull();
    expect(profile.offers.map((offer) => offer.market.status)).toEqual([
      'target',
      'target',
    ]);
  });

  it('keeps a named domain with an unclear 04 market as profiled', () => {
    const after = afterResult();
    after.offers = after.offers.map((offer) => ({
      ...offer,
      market: market('unclear'),
    }));

    expect(buildCompanyProfile(after).status).toBe('profiled');
  });

  it('keeps a named domain with all 04 offers unavailable as profiled', () => {
    const after = afterResult();
    after.offers = after.offers.map((offer) => ({
      ...offer,
      market: {
        status: 'other',
        resolvedBy: 'evidence',
        evidence: [],
        channels: {
          delivery: 'closed',
          pickup: 'closed',
          purchase: 'closed',
        },
        conflict: false,
      },
    }));

    expect(buildCompanyProfile(after).status).toBe('profiled');
  });
});
