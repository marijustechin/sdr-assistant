import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import {
  prepareProfilingInput,
  type HomepageScraper,
} from '../src/modules/research/stages/04-company-profiling/company-profiling.input';
import type { PageAssessmentResult } from '../src/modules/research/stages/03-page-assessment/page-assessment-result';

vi.mock('../src/modules/research/lib/llm-chat.js', () => ({
  llmChat: vi.fn(),
}));

import { llmChat } from '../src/modules/research/lib/llm-chat.js';

const fixture = JSON.parse(
  readFileSync(
    new URL('./fixtures/v5-16-domains.json', import.meta.url),
    'utf8',
  ),
) as PageAssessmentResult;

function fakeScrape(options: { failHosts?: readonly string[] } = {}) {
  const calls: string[] = [];
  const scrape: HomepageScraper = async (url) => {
    calls.push(url);
    const host = new URL(url).hostname.replace(/^www\./, '');

    if (options.failHosts?.includes(host)) {
      throw new Error(`homepage offline: ${host}`);
    }

    return {
      url,
      title: `Home ${host}`,
      markdown: `HOMEPAGE ${host}\n\n${'home page text '.repeat(20)}`,
      links: [
        `${url}kontaktai`,
        `${url}pristatymas`,
        `${url}naujienos/2026/11/23`,
        'https://example.com/kontaktai',
      ],
    };
  };

  return { scrape, calls };
}

describe('prepareProfilingInput — saved v5 16-domain result', () => {
  it('keeps every domain and offer, with the original a/b counts', async () => {
    const input = await prepareProfilingInput(fixture, fakeScrape().scrape);
    const offers = input.domains.flatMap((domain) => domain.offers);

    expect(input.domains).toHaveLength(16);
    expect(offers).toHaveLength(16);
    expect(offers.filter((offer) => offer.verdict === 'a')).toHaveLength(4);
    expect(offers.filter((offer) => offer.verdict === 'b')).toHaveLength(12);
  });

  it('keeps every offer traceable to its 03 page and market basis', async () => {
    const input = await prepareProfilingInput(fixture, fakeScrape().scrape);

    for (const entry of fixture.domains) {
      const prepared = input.domains.find(
        (domain) => domain.domain === entry.domain,
      );

      expect(prepared).toBeDefined();
      expect(prepared?.offers.map((offer) => offer.sourceUrl)).toEqual(
        entry.pages.map((page) => page.page.url),
      );

      prepared?.offers.forEach((offer, index) => {
        const page = entry.pages[index]!;

        expect(offer.id).toBe(`03-${String(index + 1).padStart(4, '0')}`);
        expect(offer.verdict).toBe(page.verdict);
        expect(offer.marketFrom03.status).toBe(page.facts.market.status);
        expect(offer.marketFrom03.note).toBe(page.facts.market.note);
        expect(offer.marketFrom03.sourceUrl).toBe(page.page.url);
        expect(offer.traits).toEqual(
          Object.fromEntries(
            Object.entries(page.facts.traits).map(([name, trait]) => [
              name,
              trait.match,
            ]),
          ),
        );
      });
    }
  });

  it('does not scrape a homepage that already exists in 03', async () => {
    const source = fixture.domains[0]!.pages[0]!;
    const data: PageAssessmentResult = {
      ...fixture,
      domains: [
        {
          domain: 'pvz.lt',
          pages: [
            {
              ...source,
              page: {
                ...source.page,
                url: 'https://pvz.lt/',
                canonicalUrl: 'https://pvz.lt/',
                domain: 'pvz.lt',
                content:
                  'Parduodame dailylentes. [Kontaktai](https://pvz.lt/kontaktai) ir [Pristatymas](/pristatymas/).',
              },
            },
          ],
        },
      ],
    };
    const { scrape, calls } = fakeScrape();
    const input = await prepareProfilingInput(data, scrape);
    const domain = input.domains[0];

    expect(calls).toEqual([]);
    expect(domain?.homepage?.source).toBe('03');
    expect(domain?.links.map((link) => link.kind)).toEqual(['contact']);
    expect(domain?.links.map((link) => link.url)).toEqual([
      'https://pvz.lt/kontaktai',
    ]);
  });

  it('scrapes other homepages and only keeps same-host contact links', async () => {
    const { scrape, calls } = fakeScrape();
    const input = await prepareProfilingInput(fixture, scrape);
    const domain = input.domains.find(
      (entry) => entry.domain === fixture.domains[0]!.domain,
    );

    expect(calls.length).toBeGreaterThan(0);
    expect(domain?.homepage?.source).toBe('scrape');
    expect(domain?.links.every((link) => link.kind === 'contact')).toBe(true);
    expect(
      domain?.links.every(
        (link) =>
          new URL(link.url).hostname.replace(/^www\./, '') === domain.domain,
      ),
    ).toBe(true);
    expect(
      domain?.links.some((link) => link.url.includes('/naujienos/')),
    ).toBe(false);
  });

  it('makes zero LLM calls', async () => {
    await prepareProfilingInput(fixture, fakeScrape().scrape);
    expect(llmChat).not.toHaveBeenCalled();
  });

  it('continues when a homepage scrape fails but 03 still has page text', async () => {
    const host = fixture.domains[0]!.domain;
    const { scrape } = fakeScrape({ failHosts: [host] });
    const input = await prepareProfilingInput(fixture, scrape);
    const domain = input.domains.find((entry) => entry.domain === host);

    expect(domain?.homepage).toBeNull();
    expect(domain?.error).toBeUndefined();
    expect(domain?.offers.length).toBeGreaterThan(0);
    expect(domain?.excerpts.length).toBeGreaterThan(0);
  });

  it('reports fetch_failed when neither 03 text nor a homepage is available', async () => {
    const source = fixture.domains[0]!.pages[0]!;
    const data: PageAssessmentResult = {
      targetCountry: fixture.targetCountry,
      targetLanguage: fixture.targetLanguage,
      product: fixture.product,
      domains: [
        {
          domain: 'empty.lt',
          pages: [
            {
              ...source,
              page: {
                ...source.page,
                url: 'https://empty.lt/preke',
                canonicalUrl: 'https://empty.lt/preke',
                domain: 'empty.lt',
                content: null,
              },
            },
          ],
        },
      ],
    };
    const input = await prepareProfilingInput(
      data,
      fakeScrape({ failHosts: ['empty.lt'] }).scrape,
    );

    expect(input.domains[0]?.error?.code).toBe('fetch_failed');
  });
});
