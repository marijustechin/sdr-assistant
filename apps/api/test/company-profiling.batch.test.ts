import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import {
  noPageReason,
  profileAll,
} from '../src/modules/research/stages/04-company-profiling/company-profiling.batch';
import type {
  FirstCallChat,
  FirstCallResult,
} from '../src/modules/research/stages/04-company-profiling/company-profiling.first-call';
import type { HomepageScraper } from '../src/modules/research/stages/04-company-profiling/company-profiling.input';
import type { PageAssessmentResult } from '../src/modules/research/stages/03-page-assessment/page-assessment-result';

const full = JSON.parse(
  readFileSync(
    new URL('./fixtures/v5-16-domains.json', import.meta.url),
    'utf8',
  ),
) as PageAssessmentResult;
const fixture: PageAssessmentResult = {
  ...full,
  domains: full.domains.slice(0, 2),
};

function reply(content: string) {
  return {
    choices: [{ message: { content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 },
  };
}

function fakeChat(options: { email?: boolean } = {}): FirstCallChat {
  return async (_prompt, rawPayload) => {
    const payload = rawPayload as {
      domain: string;
      offers: Array<{ id: string }>;
      homepage?: { url: string };
    };
    const sourceUrl =
      payload.homepage?.url ?? `https://${payload.domain}/`;

    return reply(
      JSON.stringify({
        company: {
          name: `Company ${payload.domain}`,
          legalName: null,
          code: null,
          vat: null,
          address: null,
          city: null,
          country: null,
          emails:
            options.email === false
              ? []
              : [
                  {
                    value: `info@${payload.domain}`,
                    label: 'general',
                    sourceUrl,
                  },
                ],
          phones: [],
          contactFormUrl: null,
        },
        offers: payload.offers.map((offer) => ({
          id: offer.id,
          marketEvidence: [],
          prices: [],
        })),
        nextPage: null,
        notes: null,
      }),
    );
  };
}

function fakeScrape(
  options: { failGap?: boolean; shortGap?: boolean } = {},
): HomepageScraper {
  return async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname;

    if (path === '/' || path === '') {
      return {
        url,
        title: 'Home',
        markdown: `Company contacts: info@${parsed.hostname}`,
        links: [`${parsed.origin}/kontaktai`],
      };
    }

    if (options.failGap) throw new Error('gap page offline');
    if (options.shortGap) {
      return { url, title: 'Kontaktai', markdown: 'Trumpa.', links: [] };
    }

    return {
      url,
      title: 'Kontaktai',
      markdown: `Kontaktai: info@${parsed.hostname}`,
      links: [],
    };
  };
}

describe('profileAll with a small stable 04 input', () => {
  it('creates one profile per domain and preserves every 03 offer', async () => {
    const result = await profileAll(fixture, {
      scrape: fakeScrape(),
      chat: fakeChat(),
    });

    expect(result.domains).toHaveLength(2);
    expect(result.domains.flatMap((profile) => profile.offers)).toHaveLength(2);
    expect(result.summary.domains).toBe(2);

    for (const entry of fixture.domains) {
      const profile = result.domains.find(
        (candidate) => candidate.domain === entry.domain,
      );
      expect(profile?.offers.map((offer) => offer.verdict)).toEqual(
        entry.pages.map((page) => page.verdict),
      );
      expect(profile?.offers.map((offer) => offer.sourceUrl)).toEqual(
        entry.pages.map((page) => page.page.url),
      );
    }
  });

  it('records a failed gap fetch instead of a second call', async () => {
    const result = await profileAll(fixture, {
      scrape: fakeScrape({ failGap: true }),
      chat: fakeChat({ email: false }),
    });

    expect(result.domains).toHaveLength(2);
    expect(
      result.diagnostics.some((diagnostic) => diagnostic.secondCall === 'fetch-failed'),
    ).toBe(true);
  });

  it('records short gap content instead of a second call', async () => {
    const result = await profileAll(fixture, {
      scrape: fakeScrape({ shortGap: true }),
      chat: fakeChat({ email: false }),
    });

    expect(result.domains).toHaveLength(2);
    expect(
      result.diagnostics.some((diagnostic) => diagnostic.secondCall === 'short-content'),
    ).toBe(true);
  });

  it('reports only a contact link when no gap page is usable', () => {
    const reason = noPageReason({
      market: false,
      contact: true,
      links: [
        {
          id: 'L1',
          url: 'https://example.lt/kontaktai',
          anchor: 'Kontaktai',
          kind: 'contact',
        },
      ],
      pages: [],
    });

    expect(reason).toBe(
      'Contact gap remains; no contact link selected. One contact link was available.',
    );
  });
});
