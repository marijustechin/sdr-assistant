import { describe, expect, it, vi } from 'vitest';

import {
  fillProfilingGaps,
  planGapFill,
} from '../src/modules/research/stages/04-company-profiling/company-profiling.gap-fill';
import {
  validateFirstCall,
  type FirstCallChat,
  type FirstCallContext,
  type FirstCallResult,
} from '../src/modules/research/stages/04-company-profiling/company-profiling.first-call';
import type {
  CompanyProfilingInput,
  HomepageScraper,
  ProfilingDomainInput,
} from '../src/modules/research/stages/04-company-profiling/company-profiling.input';
import { companyProfilingAnswerSchema } from '../src/modules/research/stages/04-company-profiling/company-profiling.schema';

const HOME = 'https://pvz.lt/';
const CATALOG = 'https://pvz.lt/katalogas';
const CONTACT = 'https://pvz.lt/kontaktai';

const product = {
  productName: 'Termo abachi dailylentė',
  categoryName: 'Pirties dailylentės',
  generalCategoryName: 'Dailylentės',
};

const domain: ProfilingDomainInput = {
  domain: 'pvz.lt',
  offers: [
    {
      id: '03-0001',
      item: 'Termo abachi dailylentė UTS 15×140mm',
      verdict: 'a',
      traits: { material: 'confirmed', treatment: 'confirmed' },
      marketFrom03: {
        status: 'unclear',
        note: null,
        sourceUrl: CATALOG,
        quote: null,
      },
      quote: 'Kaina 62,00 €/m².',
      sourceUrl: CATALOG,
    },
    {
      id: '03-0002',
      item: 'Liepos dailylentė',
      verdict: 'b',
      traits: { material: 'differs', treatment: 'unknown' },
      marketFrom03: {
        status: 'unclear',
        note: null,
        sourceUrl: CATALOG,
        quote: null,
      },
      quote: 'Liepos dailylentė.',
      sourceUrl: CATALOG,
    },
  ],
  excerpts: [
    {
      id: '03-0001',
      url: CATALOG,
      title: 'Katalogas',
      verdict: 'a',
      text: 'Termo abachi dailylentė UTS 15×140mm. Kaina 62,00 €/m².',
      chars: 58,
      truncated: false,
    },
  ],
  homepage: {
    url: HOME,
    title: 'Pvz',
    text: 'Parduodame medieną. Tel. +370 600 00000.',
    source: 'scrape',
  },
  links: [
    {
      id: 'L1',
      url: CONTACT,
      anchor: 'Kontaktai',
      kind: 'contact',
    },
  ],
  fetchAttempts: 1,
};

const context: FirstCallContext = {
  targetCountry: 'Lithuania',
  targetLanguage: 'Lithuanian',
  product,
  domain,
  model: 'deepseek-flash',
};

const firstAnswer = {
  company: {
    name: 'Pvz UAB',
    legalName: null,
    code: null,
    vat: null,
    address: null,
    city: null,
    country: null,
    emails: [],
    phones: [
      {
        value: '+370 600 00000',
        label: 'sales',
        sourceUrl: HOME,
      },
    ],
    contactFormUrl: null,
  },
  offers: [
    { id: '03-0001', marketEvidence: [], prices: [] },
    { id: '03-0002', marketEvidence: [], prices: [] },
  ],
  nextPage: null,
  notes: null,
};

function firstResult(): FirstCallResult {
  return validateFirstCall(
    context,
    companyProfilingAnswerSchema.parse(firstAnswer),
    { raw: JSON.stringify(firstAnswer), usage: null },
  );
}

function input(): CompanyProfilingInput {
  return {
    targetCountry: 'Lithuania',
    targetLanguage: 'Lithuanian',
    product,
    domains: [domain],
  };
}

function secondAnswer() {
  return {
    company: {
      name: 'Pvz UAB',
      legalName: null,
      code: null,
      vat: null,
      address: 'Vilnius',
      city: 'Vilnius',
      country: 'Lietuva',
      emails: [
        {
          value: 'info@pvz.lt',
          label: 'general',
          sourceUrl: CONTACT,
        },
      ],
      phones: [],
      contactFormUrl: null,
    },
    offers: [
      {
        id: '03-0001',
        marketEvidence: [
          {
            channel: 'pickup',
            direction: 'allows',
            scope: 'offer',
            appliesTo: ['03-0001'],
            quote: 'Atsiėmimas Vilniuje.',
            sourceUrl: CONTACT,
          },
        ],
        prices: [],
      },
    ],
    nextPage: null,
    notes: null,
  };
}

function contactScrape(options: { fail?: boolean; short?: boolean } = {}): {
  scrape: HomepageScraper;
  calls: string[];
} {
  const calls: string[] = [];
  const scrape: HomepageScraper = async (url) => {
    calls.push(url);
    if (options.fail) throw new Error('contact page offline');
    if (options.short) {
      return { url, title: 'Kontaktai', markdown: 'Trumpa.', links: [] };
    }

    return {
      url,
      title: 'Kontaktai',
      markdown: `Kontaktai. Atsiėmimas Vilniuje. Rašykite info@pvz.lt. ${'Papildoma kontaktų informacija. '.repeat(10)}`,
      links: [],
    };
  };

  return { scrape, calls };
}

function secondChat(): { chat: FirstCallChat; calls: number } {
  const chat = vi.fn(async () => ({
    choices: [
      {
        message: { content: JSON.stringify(secondAnswer()) },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 },
  }));

  return {
    chat: chat as FirstCallChat,
    get calls() {
      return chat.mock.calls.length;
    },
  };
}

describe('fillProfilingGaps — contact-only gap fill', () => {
  it('fetches the contact page and merges one follow-up call', async () => {
    const { scrape, calls } = contactScrape();
    const second = secondChat();
    const result = await fillProfilingGaps(
      input(),
      firstResult(),
      scrape,
      second.chat,
    );

    expect(calls).toEqual([CONTACT]);
    expect(result.pages.map((page) => page.kind)).toEqual(['contact']);
    expect(result.newPages).toHaveLength(1);
    expect(result.newPages[0]?.url).toBe(CONTACT);
    expect(result.company.after.emails).toEqual(['info@pvz.lt']);
    expect(result.offers[0]?.after.status).toBe('target');
    expect(second.calls).toBe(1);
  });

  it('does not call the LLM when the contact fetch fails', async () => {
    const second = secondChat();
    const result = await fillProfilingGaps(
      input(),
      firstResult(),
      contactScrape({ fail: true }).scrape,
      second.chat,
    );

    expect(second.calls).toBe(0);
    expect(result.additionalFetches).toBe(1);
    expect(result.pages[0]?.error).not.toBeNull();
  });

  it('does not call the LLM when the contact content is short', async () => {
    const second = secondChat();
    const result = await fillProfilingGaps(
      input(),
      firstResult(),
      contactScrape({ short: true }).scrape,
      second.chat,
    );

    expect(second.calls).toBe(0);
    expect(result.additionalFetches).toBe(1);
    expect(result.newPages).toEqual([]);
  });

  it('plans only a contact page; market is not a gap', () => {
    const plan = planGapFill(domain, firstResult());

    expect(plan.market).toBe(false);
    expect(plan.contact).toBe(true);
    expect(plan.pages).toEqual([{ kind: 'contact', url: CONTACT }]);
  });
});
