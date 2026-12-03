import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import type { DeepSeekResponse } from '../src/modules/research/types.js';
import type { PageAssessmentResult } from '../src/modules/research/stages/03-page-assessment/page-assessment-result.js';
import { profileAll } from '../src/modules/research/stages/04-company-profiling/company-profiling.batch.js';
import { ResearchController } from '../src/modules/research/research.controller.js';
import { ResearchService } from '../src/modules/research/research.service.js';
import type { CompanyProfilingService } from '../src/modules/research/stages/04-company-profiling/company-profiling.service.js';
import type { PageAssessmentService } from '../src/modules/research/stages/03-page-assessment/page-assessment.service.js';
import type { PageCollectionService } from '../src/modules/research/stages/02-page-collection/page-collection.service.js';
import type { ProductIdentificationService } from '../src/modules/research/stages/01-product-identification/product-identification.service.js';
import type { PrismaService } from '../src/modules/prisma/prisma.service.js';
import type { SettingsService } from '../src/modules/settings/settings.service.js';

const fixture = JSON.parse(
  readFileSync(
    new URL('./fixtures/v5-16-domains.json', import.meta.url),
    'utf8',
  ),
) as PageAssessmentResult;

function reply(content: string): DeepSeekResponse {
  return {
    choices: [{ message: { content }, finish_reason: null }],
  };
}

function answerFor(payload: {
  domain: string;
  offers: Array<{ id: string; verdict: 'a' | 'b' }>;
  homepage: { url: string } | null;
  excerpts: Array<{ url: string }>;
}) {
  const sourceUrl =
    payload.homepage?.url ??
    payload.excerpts[0]?.url ??
    `https://${payload.domain}/`;

  return {
    company: {
      name: `Company ${payload.domain}`,
      legalName: null,
      code: null,
      vat: null,
      address: null,
      city: null,
      country: null,
      emails: [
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
  };
}

describe('04 integration with the saved v5 03.2 result', () => {
  it('passes the five local values to the first 04 call and keeps all 16 offers traceable', async () => {
    const firstPayloads: unknown[] = [];
    const chat = vi.fn(async (_prompt: string, payload: unknown) => {
      firstPayloads.push(payload);
      return reply(JSON.stringify(answerFor(payload as Parameters<typeof answerFor>[0])));
    });
    const scrape = vi.fn(async (url: string) => ({
      url,
      title: 'Homepage',
      markdown: `Homepage for ${url}.`,
      links: [],
    }));

    const result = await profileAll(fixture, { scrape, chat });

    expect(result.targetCountry).toBe(fixture.targetCountry);
    expect(result.targetLanguage).toBe(fixture.targetLanguage);
    expect(result.product).toEqual(fixture.product);
    expect(result.domains).toHaveLength(16);
    expect(result.domains.every((profile) => profile.status === 'profiled')).toBe(
      true,
    );

    const first = firstPayloads[0] as {
      targetCountry: string;
      targetLanguage: string;
      product: PageAssessmentResult['product'];
    };

    expect(first.targetCountry).toBe(fixture.targetCountry);
    expect(first.targetLanguage).toBe(fixture.targetLanguage);
    expect(first.product.productName).toBe(fixture.product.productName);
    expect(first.product.categoryName).toBe(fixture.product.categoryName);
    expect(first.product.generalCategoryName).toBe(
      fixture.product.generalCategoryName,
    );

    const fixtureOffers = new Map(
      fixture.domains.flatMap((domain) =>
        domain.pages.map((page) => [
          page.page.url,
          {
            page,
            verdict: page.verdict,
            domain: domain.domain,
          },
        ]),
      ),
    );
    const profileOffers = result.domains.flatMap((profile) => profile.offers);

    expect(profileOffers).toHaveLength(16);
    expect(profileOffers.filter((offer) => offer.verdict === 'a')).toHaveLength(
      4,
    );
    expect(profileOffers.filter((offer) => offer.verdict === 'b')).toHaveLength(
      12,
    );

    for (const offer of profileOffers) {
      const original = fixtureOffers.get(offer.sourceUrl);
      expect(original).toBeDefined();
      expect(original?.verdict).toBe(offer.verdict);
      expect(offer.traits).toEqual(
        Object.fromEntries(
          Object.entries(original!.page.facts.traits).map(([name, trait]) => [
            name,
            trait.match,
          ]),
        ),
      );
      expect(offer.marketFrom03.status).toBe(
        original!.page.facts.market.status,
      );
      expect(offer.marketFrom03.note).toBe(
        original!.page.facts.market.note,
      );
      expect(offer.marketFrom03.sourceUrl).toBe(original!.page.page.url);
    }
  });

  it('serves the 16 company profiles through GET /research/:jobId', async () => {
    const chat = vi.fn(async (_prompt: string, payload: unknown) =>
      reply(JSON.stringify(answerFor(payload as Parameters<typeof answerFor>[0]))),
    );
    const scrape = vi.fn(async (url: string) => ({
      url,
      title: 'Homepage',
      markdown: `Homepage for ${url}.`,
      links: [],
    }));
    const profiled = await profileAll(fixture, { scrape, chat });
    const companies = profiled.domains;
    const row = {
      id: 'job-04',
      productId: 'product-1',
      country: 'Lithuania',
      status: 'COMPLETED',
      stage: null,
      result: {
        completedThrough: '04-company-profiling',
        companies,
      },
      error: null,
      lastHeartbeatAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const prisma = {
      research: {
        findUnique: vi.fn(async () => row),
      },
    };
    const service = new ResearchService(
      {} as ProductIdentificationService,
      {} as PageCollectionService,
      {} as PageAssessmentService,
      {} as CompanyProfilingService,
      prisma as unknown as PrismaService,
      {} as SettingsService,
    );
    const controller = new ResearchController(service);

    const response = await controller.getById('job-04');

    expect(response.result).toEqual({
      completedThrough: '04-company-profiling',
      companies,
    });

    const served = (response.result as { companies: typeof companies }).companies;

    expect(served).toHaveLength(16);
    expect(served.every((profile) => profile.status === 'profiled')).toBe(true);
    expect(served.flatMap((profile) => profile.offers)).toHaveLength(16);
    expect(
      served
        .flatMap((profile) => profile.offers)
        .filter((offer) => offer.verdict === 'a'),
    ).toHaveLength(4);
    expect(
      served
        .flatMap((profile) => profile.offers)
        .filter((offer) => offer.verdict === 'b'),
    ).toHaveLength(12);
  });
});
