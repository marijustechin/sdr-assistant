import { describe, expect, it } from 'vitest';

import {
  buildFirstCallPayload,
  runFirstCall,
  validateFirstCall,
  type FirstCallChat,
  type FirstCallContext,
  type FirstCallUsage,
} from '../src/modules/research/stages/04-company-profiling/company-profiling.first-call';
import type { ProfilingDomainInput } from '../src/modules/research/stages/04-company-profiling/company-profiling.input';
import { companyProfilingAnswerSchema } from '../src/modules/research/stages/04-company-profiling/company-profiling.schema';
import {
  COMPANY_PROFILING_PROMPT,
  COMPANY_PROFILING_PROMPT_VERSION,
} from '../src/modules/research/stages/04-company-profiling/company-profiling.prompt';

const HOME = 'https://pvz.lt/';
const PRODUCT_PAGE = 'https://pvz.lt/termo-abachi-uts-15x140';
const OTHER_PAGE = 'https://pvz.lt/liepos-dailylente';

const PRODUCT_TEXT =
  'Termo abachi dailylentė UTS 15×140mm. Kaina 69,00 €/m². Atsiėmimas Vilniuje.';
const OTHER_TEXT =
  'Liepos dailylentė. Kaina 25,00 €/m². Atsiėmimas Vilniuje.';
const HOME_TEXT =
  'Parduodame medieną. Susisiekite: info@pvz.lt, tel. +370 600 00000.';

const domain: ProfilingDomainInput = {
  domain: 'pvz.lt',
  offers: [
    {
      id: '03-0001',
      item: 'Termo abachi dailylentė UTS 15×140',
      verdict: 'a',
      traits: { material: 'confirmed', treatment: 'confirmed' },
      marketFrom03: {
        status: 'target',
        note: 'Atsiėmimas Vilniuje',
        sourceUrl: PRODUCT_PAGE,
        quote: 'Atsiėmimas Vilniuje',
      },
      quote: 'Kaina 69,00 €/m².',
      sourceUrl: PRODUCT_PAGE,
    },
    {
      id: '03-0002',
      item: 'Liepos dailylentė',
      verdict: 'b',
      traits: { material: 'differs', treatment: 'unknown' },
      marketFrom03: {
        status: 'unclear',
        note: null,
        sourceUrl: OTHER_PAGE,
        quote: null,
      },
      quote: 'Liepos dailylentė.',
      sourceUrl: OTHER_PAGE,
    },
  ],
  excerpts: [
    {
      id: '03-0001',
      url: PRODUCT_PAGE,
      title: 'Termo abachi',
      verdict: 'a',
      text: PRODUCT_TEXT,
      chars: PRODUCT_TEXT.length,
      truncated: false,
    },
    {
      id: '03-0002',
      url: OTHER_PAGE,
      title: 'Liepos',
      verdict: 'b',
      text: OTHER_TEXT,
      chars: OTHER_TEXT.length,
      truncated: false,
    },
  ],
  homepage: {
    url: HOME,
    title: 'Pvz',
    text: HOME_TEXT,
    source: 'scrape',
  },
  links: [
    {
      id: 'L1',
      url: 'https://pvz.lt/kontaktai',
      anchor: 'Kontaktų forma',
      kind: 'contact',
    },
  ],
  fetchAttempts: 1,
};

const context: FirstCallContext = {
  targetCountry: 'Lithuania',
  targetLanguage: 'Lithuanian',
  product: {
    productName: 'Termo abachi dailylentė',
    categoryName: 'Pirties dailylentės',
    generalCategoryName: 'Dailylentės',
  },
  domain,
  model: 'deepseek-flash',
};

const CATALOG_URL = 'https://pirtele.lt/katalogas';
const CATALOG_TEXT = [
  '# Termo abachi dailylentė 3D 18x140mm, A rūšis',
  'Kaina 69,00 €/m²',
  '# Termo abachi dailylentė UTS 15x140mm, A rūšis',
  'Kaina 62,00 €/m²',
  '# Termo abachi dailylentė A rūšis',
  'Kaina 63,00 €/m²',
].join('\n');

const pirteleContext: FirstCallContext = {
  targetCountry: 'Lithuania',
  targetLanguage: 'Lithuanian',
  product: context.product,
  domain: {
    domain: 'pirtele.lt',
    offers: [
      {
        id: '03-0001',
        item: 'Termo abachi dailylentė 3D 18x140',
        verdict: 'a',
        traits: { material: 'confirmed', treatment: 'confirmed' },
        marketFrom03: {
          status: 'unclear',
          note: null,
          sourceUrl: CATALOG_URL,
          quote: null,
        },
        quote: '69,00 €/m²',
        sourceUrl: CATALOG_URL,
      },
      {
        id: '03-0002',
        item: 'Termo abachi dailylentė UTS 15x140',
        verdict: 'a',
        traits: { material: 'confirmed', treatment: 'confirmed' },
        marketFrom03: {
          status: 'unclear',
          note: null,
          sourceUrl: CATALOG_URL,
          quote: null,
        },
        quote: '62,00 €/m²',
        sourceUrl: CATALOG_URL,
      },
      {
        id: '03-0003',
        item: 'Termo abachi dailylentė A rūšis',
        verdict: 'a',
        traits: { material: 'confirmed', treatment: 'confirmed' },
        marketFrom03: {
          status: 'unclear',
          note: null,
          sourceUrl: CATALOG_URL,
          quote: null,
        },
        quote: '62,00 €/m²',
        sourceUrl: CATALOG_URL,
      },
    ],
    excerpts: [
      {
        id: '03-0003',
        url: CATALOG_URL,
        title: 'Katalogas',
        verdict: 'a',
        text: CATALOG_TEXT,
        chars: CATALOG_TEXT.length,
        truncated: false,
      },
    ],
    homepage: null,
    links: [],
    fetchAttempts: 0,
  },
  model: 'deepseek-flash',
};

type MutableAnswer = {
  company: {
    name: string | null;
    legalName: string | null;
    code: string | null;
    vat: string | null;
    address: string | null;
    city: string | null;
    country: string | null;
    emails: Array<Record<string, unknown>>;
    phones: Array<Record<string, unknown>>;
    contactFormUrl: string | null;
  };
  offers: Array<{
    id: string;
    marketEvidence: Array<Record<string, unknown>>;
    prices: Array<Record<string, unknown>>;
  }>;
  nextPage: { id: string; kind: string } | null;
  notes: string | null;
};

const baseAnswer: MutableAnswer = {
  company: {
    name: 'Pavyzdys UAB',
    legalName: null,
    code: null,
    vat: null,
    address: null,
    city: 'Vilnius',
    country: 'Lietuva',
    emails: [
      { value: 'info@pvz.lt', label: 'general', sourceUrl: HOME },
    ],
    phones: [
      { value: '+370 600 00000', label: 'sales', sourceUrl: HOME },
    ],
    contactFormUrl: 'https://pvz.lt/kontaktai',
  },
  offers: [
    {
      id: '03-0001',
      marketEvidence: [
        {
          channel: 'pickup',
          direction: 'allows',
          scope: 'domain',
          appliesTo: ['03-0001'],
          quote: 'Atsiėmimas Vilniuje.',
          sourceUrl: PRODUCT_PAGE,
        },
      ],
      prices: [
        {
          amount: 69,
          currency: 'EUR',
          unit: 'm2',
          vatIncluded: null,
          priceType: 'exact',
          variant: 'UTS 15×140',
          quote: 'Kaina 69,00 €/m².',
          sourceUrl: PRODUCT_PAGE,
        },
      ],
    },
    {
      id: '03-0002',
      marketEvidence: [
        {
          channel: 'pickup',
          direction: 'allows',
          scope: 'offer',
          appliesTo: ['03-0002'],
          quote: 'Atsiėmimas Vilniuje.',
          sourceUrl: OTHER_PAGE,
        },
      ],
      prices: [],
    },
  ],
  nextPage: { id: 'L1', kind: 'contact' },
  notes: 'ok',
};

const usage: FirstCallUsage = {
  promptTokens: 1200,
  completionTokens: 300,
  totalTokens: 1500,
};

function clone(): MutableAnswer {
  return structuredClone(baseAnswer);
}

function validate(answer: MutableAnswer, resultUsage: FirstCallUsage | null = usage) {
  return validateFirstCall(
    context,
    companyProfilingAnswerSchema.parse(answer),
    { raw: JSON.stringify(answer), usage: resultUsage },
  );
}

describe('validateFirstCall — verified quotes and inherited 03 facts', () => {
  it('keeps a valid profile and inherits verdict and traits from 03', () => {
    const result = validate(clone());

    expect(result.domain).toBe('pvz.lt');
    expect(result.promptVersion).toBe(COMPANY_PROFILING_PROMPT_VERSION);
    expect(result.model).toBe('deepseek-flash');
    expect(result.usage).toEqual(usage);
    expect(result.dropped).toEqual([]);

    expect(result.offers[0]?.verdict).toBe('a');
    expect(result.offers[0]?.traits).toEqual({
      material: 'confirmed',
      treatment: 'confirmed',
    });
    expect(result.offers[0]?.market.status).toBe('target');
    expect(result.offers[0]?.prices).toHaveLength(1);
    expect(result.offers[1]?.verdict).toBe('b');
    expect(result.offers[1]?.market.status).toBe('target');

    expect(result.company.emails.map((email) => email.value)).toEqual([
      'info@pvz.lt',
    ]);
    expect(result.company.phones.map((phone) => phone.value)).toEqual([
      '+370 600 00000',
    ]);
    expect(result.company.contactFormUrl).toBe('https://pvz.lt/kontaktai');
    expect(result.company.sources).toContain(HOME);
    expect(result.nextPage).toEqual({
      id: 'L1',
      url: 'https://pvz.lt/kontaktai',
      anchor: 'Kontaktų forma',
      kind: 'contact',
    });
  });

  it('drops a price whose quote is not on the cited page and keeps the offer', () => {
    const answer = clone();
    answer.offers[0]!.prices[0]!.sourceUrl = OTHER_PAGE;

    const result = validate(answer);

    // 69 €/m² is printed on the product page, not on the liepos page.
    expect(result.offers[0]?.prices).toEqual([]);
    expect(result.offers[0]?.verdict).toBe('a');
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'price',
        offerId: '03-0001',
        reason: 'quote_not_found',
      }),
    );
  });

  it('drops market evidence whose quote is not on the cited page', () => {
    const answer = clone();
    answer.offers[0]!.marketEvidence[0]!.quote = 'Nėra tokios citatos.';

    const result = validate(answer);

    expect(result.offers[0]?.market.status).toBe('unclear');
    expect(result.offers[0]?.market.basis).toBe('03');
    expect(result.offers[0]?.market.resolvedBy).toBe('none');
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'evidence',
        offerId: '03-0001',
        reason: 'quote_not_found',
      }),
    );
  });

  it('rejects prices for a "b" offer', () => {
    const answer = clone();
    answer.offers[1]!.prices = [
      {
        amount: 25,
        currency: 'EUR',
        unit: 'm2',
        vatIncluded: null,
        priceType: 'exact',
        variant: null,
        quote: 'Kaina 25,00 €/m².',
        sourceUrl: OTHER_PAGE,
      },
    ];

    const result = validate(answer);

    expect(result.offers[1]?.prices).toEqual([]);
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'price',
        offerId: '03-0002',
        reason: 'price_for_b_offer',
      }),
    );
  });

  it('rejects a price that is quoted correctly but belongs to another product', () => {
    const answer = clone();
    answer.offers[0]!.prices[0] = {
      amount: 25,
      currency: 'EUR',
      unit: 'm2',
      vatIncluded: null,
      priceType: 'exact',
      variant: null,
      quote: 'Kaina 25,00 €/m².',
      sourceUrl: OTHER_PAGE,
    };

    const result = validate(answer);

    expect(result.offers[0]?.prices).toEqual([]);
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'price',
        offerId: '03-0001',
        reason: 'price_product_mismatch',
      }),
    );
  });

  it('rejects evidence that applies to an unknown offer id', () => {
    const answer = clone();
    answer.offers[0]!.marketEvidence[0]!.appliesTo = ['03-9999'];

    const result = validate(answer);

    expect(result.offers[0]?.market.resolvedBy).toBe('none');
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'evidence',
        offerId: '03-0001',
        reason: 'unknown_applies_to',
      }),
    );
  });

  it('accepts only nextPage ids from this domain link list', () => {
    const answer = clone();
    answer.nextPage = { id: 'L99', kind: 'contact' };

    const result = validate(answer);

    expect(result.nextPage).toBeNull();
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'next_page',
        reason: 'next_page_not_in_list',
      }),
    );
  });

  it('drops an email that is not printed on a supplied page', () => {
    const answer = clone();
    answer.company.emails[0] = {
      value: 'sales@kitas.lt',
      label: 'sales',
      sourceUrl: HOME,
    };

    const result = validate(answer);

    expect(result.company.emails).toEqual([]);
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'email',
        reason: 'email_not_public',
      }),
    );
  });

  it('drops a phone that is not printed on a supplied page', () => {
    const answer = clone();
    answer.company.phones[0] = {
      value: '+370 611 11111',
      label: 'sales',
      sourceUrl: HOME,
    };

    const result = validate(answer);

    expect(result.company.phones).toEqual([]);
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'phone',
        reason: 'phone_not_public',
      }),
    );
  });
});

describe('validateFirstCall — catalogue entries and block scope', () => {
  function catalogUrl(): string {
    return pirteleContext.domain.excerpts.find(
      (excerpt) => excerpt.id === '03-0003',
    )!.url;
  }

  function catalogPrice(
    amount: number,
    quote: string,
    variant: string,
  ): Record<string, unknown> {
    return {
      amount,
      currency: 'EUR',
      unit: 'm2',
      vatIncluded: null,
      priceType: 'exact',
      variant,
      quote,
      sourceUrl: catalogUrl(),
    };
  }

  function pirteleAnswer(): MutableAnswer {
    return {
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
      },
      offers: pirteleContext.domain.offers.map((offer) => ({
        id: offer.id,
        marketEvidence: [],
        prices: [],
      })),
      nextPage: null,
      notes: null,
    };
  }

  it('accepts UTS and 3D prices from their own catalogue entries', () => {
    const answer = pirteleAnswer();
    answer.offers
      .find((offer) => offer.id === '03-0002')!
      .prices.push(
        catalogPrice(62, '62,00 €/m²', 'UTS 15x140mm, A rūšis'),
      );
    answer.offers
      .find((offer) => offer.id === '03-0003')!
      .prices.push(catalogPrice(63, '63,00 €/m²', 'A rūšis'));
    answer.offers
      .find((offer) => offer.id === '03-0001')!
      .prices.push(
        catalogPrice(69, '69,00 €/m²', '3D 18x140mm, A rūšis'),
      );

    const result = validateFirstCall(
      pirteleContext,
      companyProfilingAnswerSchema.parse(answer),
      { raw: '', usage: null },
    );

    expect(
      result.offers.find((offer) => offer.id === '03-0002')?.prices,
    ).toHaveLength(1);
    expect(
      result.offers.find((offer) => offer.id === '03-0003')?.prices,
    ).toHaveLength(1);
    expect(
      result.offers.find((offer) => offer.id === '03-0001')?.prices,
    ).toHaveLength(1);
    expect(result.dropped).toEqual([]);
  });

  it('rejects the 3D price when the UTS block claims it', () => {
    const answer = pirteleAnswer();
    answer.offers
      .find((offer) => offer.id === '03-0002')!
      .prices.push(
        catalogPrice(69, '69,00 €/m²', 'UTS 15x140mm, A rūšis'),
      );

    const result = validateFirstCall(
      pirteleContext,
      companyProfilingAnswerSchema.parse(answer),
      { raw: '', usage: null },
    );

    expect(
      result.offers.find((offer) => offer.id === '03-0002')?.prices,
    ).toEqual([]);
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'price',
        offerId: '03-0002',
        reason: 'price_product_mismatch',
      }),
    );
  });

  it('drops offer-scoped evidence that names another offer block', () => {
    const answer = clone();
    // The 03-0002 block carries a pickup quote but points it at 03-0001.
    answer.offers[1]!.marketEvidence[0]!.appliesTo = ['03-0001'];

    const result = validate(answer);

    expect(result.offers[1]?.market.resolvedBy).toBe('none');
    expect(result.offers[0]?.market.status).toBe('target');
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'evidence',
        offerId: '03-0002',
        reason: 'offer_scope_mismatch',
      }),
    );
  });

  it('keeps a domain rule that covers several known offers', () => {
    const answer = clone();
    answer.offers[0]!.marketEvidence[0]!.scope = 'domain';
    answer.offers[0]!.marketEvidence[0]!.appliesTo = ['03-0001', '03-0002'];

    const result = validate(answer);

    expect(result.offers[0]?.market.status).toBe('target');
    expect(result.offers[1]?.market.status).toBe('target');
    expect(result.dropped).toEqual([]);
  });

  it('requires the whole printed email, not an address that contains it', () => {
    const answer = clone();
    const shadow: FirstCallContext = {
      ...context,
      domain: {
        ...context.domain,
        homepage: {
          ...context.domain.homepage!,
          text: 'Susisiekite: b2b-info@pvz.lt',
        },
      },
    };

    const result = validateFirstCall(
      shadow,
      companyProfilingAnswerSchema.parse(answer),
      { raw: '', usage: null },
    );

    expect(result.company.emails).toEqual([]);
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'email',
        reason: 'email_not_public',
      }),
    );
  });

  it('does not join digits from prices, sizes and postal codes into a phone', () => {
    const answer = clone();
    const shadow: FirstCallContext = {
      ...context,
      domain: {
        ...context.domain,
        homepage: {
          ...context.domain.homepage!,
          text: 'Kaina 370 €, plotis 600, kodas 00000',
        },
      },
    };

    const result = validateFirstCall(
      shadow,
      companyProfilingAnswerSchema.parse(answer),
      { raw: '', usage: null },
    );

    expect(result.company.phones).toEqual([]);
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'phone',
        reason: 'phone_not_public',
      }),
    );
  });

  it('does not accept an unsupplied delivery URL as a contact form', () => {
    const answer = clone();
    answer.company.contactFormUrl = 'https://pvz.lt/pristatymas';

    const result = validate(answer);

    expect(result.company.contactFormUrl).toBeNull();
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'contact_form',
        reason: 'contact_form_not_supplied',
      }),
    );
  });
});

describe('validateFirstCall — delivery direction', () => {
  const SOURCE = 'https://pvz.lt/pristatymas';
  const DIRECTION_TEXT =
    'Dostawa drewna na terenie całej Polski. Dostawa drewna tylko na terenie Polski. Į Lietuvą pristatome tik darbo dienomis. Veicam piegādi visā Latvijā. Į Lietuvą nepristatome. Pristatome visoje ES, išskyrus Lietuvą.';

  const directionDomain: ProfilingDomainInput = {
    domain: 'pvz.lt',
    offers: [
      {
        id: '03-0001',
        item: 'Drewno',
        verdict: 'a',
        traits: {},
        marketFrom03: 'unclear',
        quote: 'Drewno.',
        sourceUrl: SOURCE,
      },
    ],
    excerpts: [
      {
        id: '03-0001',
        url: SOURCE,
        title: 'Pristatymas',
        verdict: 'a',
        text: DIRECTION_TEXT,
        chars: DIRECTION_TEXT.length,
        truncated: false,
      },
    ],
    homepage: null,
    links: [],
    fetchAttempts: 0,
  };

  const directionContext: FirstCallContext = {
    targetCountry: 'Lithuania',
    targetLanguage: 'Lithuanian',
    product: context.product,
    domain: directionDomain,
    model: 'deepseek-flash',
  };

  function directionAnswer(
    quote: string,
    direction: 'allows' | 'restricts' = 'restricts',
  ) {
    return {
      company: {
        name: 'Pvz UAB',
        legalName: null,
        code: null,
        vat: null,
        address: null,
        city: null,
        country: null,
        emails: [],
        phones: [],
        contactFormUrl: null,
      },
      offers: [
        {
          id: '03-0001',
          marketEvidence: [
            {
              channel: 'delivery',
              direction,
              scope: 'domain',
              appliesTo: ['03-0001'],
              quote,
              sourceUrl: SOURCE,
            },
          ],
          prices: [],
        },
      ],
      nextPage: null,
      notes: null,
    };
  }

  it('leaves delivery unknown when the quote says delivery across Poland, without "only"', () => {
    const result = validateFirstCall(
      directionContext,
      companyProfilingAnswerSchema.parse(
        directionAnswer('Dostawa drewna na terenie całej Polski.'),
      ),
      { raw: '', usage: null },
    );

    expect(result.offers[0]?.market.channels.delivery).toBe('unknown');
    expect(result.offers[0]?.market.status).toBe('unclear');
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'evidence',
        reason: 'direction_unsupported',
      }),
    );
  });

  it('keeps delivery closed when the quote explicitly says only Poland', () => {
    const result = validateFirstCall(
      directionContext,
      companyProfilingAnswerSchema.parse(
        directionAnswer('Dostawa drewna tylko na terenie Polski.'),
      ),
      { raw: '', usage: null },
    );

    expect(result.offers[0]?.market.channels.delivery).toBe('closed');
    expect(result.offers[0]?.market.status).toBe('unclear');
    expect(
      result.dropped.some((item) => item.reason === 'direction_unsupported'),
    ).toBe(false);
  });
  it('reads the same time-only sentence as unknown when restricts and open when allows', () => {
    const sentence = 'Į Lietuvą pristatome tik darbo dienomis.';

    const restricted = validateFirstCall(
      directionContext,
      companyProfilingAnswerSchema.parse(directionAnswer(sentence)),
      { raw: '', usage: null },
    );

    expect(restricted.offers[0]?.market.channels.delivery).toBe('unknown');
    expect(restricted.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'evidence',
        reason: 'direction_unsupported',
      }),
    );

    const allowed = validateFirstCall(
      directionContext,
      companyProfilingAnswerSchema.parse(
        directionAnswer(sentence, 'allows'),
      ),
      { raw: '', usage: null },
    );

    expect(allowed.offers[0]?.market.channels.delivery).toBe('open');
    expect(allowed.offers[0]?.market.status).toBe('unclear');
    expect(allowed.offers[0]?.market.basis).toBe('none');
    expect(
      allowed.dropped.some(
        (item) => item.reason === 'direction_unsupported',
      ),
    ).toBe(false);
  });

  it('drops a foreign-only delivery allow at validation', () => {
    const result = validateFirstCall(
      directionContext,
      companyProfilingAnswerSchema.parse(
        directionAnswer('Veicam piegādi visā Latvijā.', 'allows'),
      ),
      { raw: '', usage: null },
    );

    expect(result.offers[0]?.market.channels.delivery).toBe('unknown');
    expect(result.dropped).toContainEqual(
      expect.objectContaining({
        kind: 'evidence',
        reason: 'geography_unsupported',
      }),
    );
  });

  it('turns a target-country negation into a closed delivery channel', () => {
    const result = validateFirstCall(
      directionContext,
      companyProfilingAnswerSchema.parse(
        directionAnswer('Į Lietuvą nepristatome.', 'allows'),
      ),
      { raw: '', usage: null },
    );

    expect(result.offers[0]?.market.channels.delivery).toBe('closed');
    expect(result.offers[0]?.market.evidence[0]?.direction).toBe('restricts');
    expect(
      result.dropped.some((item) => item.reason === 'geography_unsupported'),
    ).toBe(false);
  });

  it('turns an EU-wide exclusion of Lithuania into a closed channel', () => {
    const result = validateFirstCall(
      directionContext,
      companyProfilingAnswerSchema.parse(
        directionAnswer('Pristatome visoje ES, išskyrus Lietuvą.', 'allows'),
      ),
      { raw: '', usage: null },
    );

    expect(result.offers[0]?.market.channels.delivery).toBe('closed');
    expect(result.offers[0]?.market.evidence[0]?.direction).toBe('restricts');
  });
});

describe('runFirstCall', () => {
  it('passes the versioned prompt and one-domain payload, then reads usage', async () => {
    let receivedPrompt = '';
    let receivedPayload: object | null = null;

    const chat: FirstCallChat = async (prompt, payload) => {
      receivedPrompt = prompt;
      receivedPayload = payload;

      return {
        choices: [
          {
            message: { content: JSON.stringify(baseAnswer) },
            finish_reason: 'stop',
          },
        ],
        usage: {
          prompt_tokens: 1200,
          completion_tokens: 300,
          total_tokens: 1500,
        },
      };
    };

    const result = await runFirstCall(context, chat);

    expect(receivedPrompt).toBe(COMPANY_PROFILING_PROMPT);
    expect(receivedPayload).toEqual(
      expect.objectContaining({
        targetCountry: 'Lithuania',
        domain: 'pvz.lt',
        offers: expect.arrayContaining([
          expect.objectContaining({ id: '03-0001', verdict: 'a' }),
          expect.objectContaining({ id: '03-0002', verdict: 'b' }),
        ]),
        excerpts: expect.any(Array),
        links: expect.any(Array),
      }),
    );
    expect(buildFirstCallPayload(context)).toEqual(receivedPayload);
    expect(result.usage).toEqual(usage);
    expect(result.raw).toContain('"company"');
    expect(result.dropped).toEqual([]);
  });

  it('rejects an answer without a JSON object', async () => {
    const chat: FirstCallChat = async () => ({
      choices: [{ message: { content: 'not json' }, finish_reason: 'stop' }],
    });

    await expect(runFirstCall(context, chat)).rejects.toThrow(
      'No JSON object in the answer',
    );
  });
});
