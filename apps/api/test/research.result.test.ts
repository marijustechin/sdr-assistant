import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  buildResearchResult,
  parseResearchCandidates,
} from '../src/modules/research/stages/01-llm-research/research.result.js';

const HERE = dirname(fileURLToPath(import.meta.url));

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function counts(companies: readonly { proposedRelevance: string }[]) {
  const result: Record<string, number> = {};

  for (const company of companies) {
    result[company.proposedRelevance] =
      (result[company.proposedRelevance] ?? 0) + 1;
  }

  return result;
}

describe('parseResearchCandidates', () => {
  it('reads an explicit relevance column and preserves evidence URLs', () => {
    const parsed = parseResearchCandidates(`
## Exact-product suppliers

| Company | Website | Country | Proposed relevance | Evidence URLs |
|---|---|---|---|---|
| Alpha UAB | \`alpha.lt\` | Lithuania | \`EXACT_PRODUCT\` | [Product](https://alpha.lt/product) · [Contact](https://alpha.lt/contact) |
| Beta UAB | — | Lithuania | \`PRODUCT_CATEGORY\` | [Offer](https://beta.lt/offer) |
`);

    expect(parsed.parse).toEqual({
      tableRows: 2,
      candidateRows: 2,
      unreadableRows: 0,
      candidateTables: 1,
      unparsedCandidateTables: 0,
    });
    expect(parsed.companies[0]).toMatchObject({
      name: 'Alpha UAB',
      website: 'alpha.lt',
      country: 'Lithuania',
      proposedRelevance: 'EXACT_PRODUCT',
    });
    expect(parsed.companies[0].evidenceUrls).toEqual([
      'https://alpha.lt/product',
      'https://alpha.lt/contact',
    ]);
    expect(parsed.companies[1].website).toBeNull();
  });

  it('copies a classification token from the section heading', () => {
    const parsed = parseResearchCandidates(`
## 1. EXACT_PRODUCT — cladding suppliers

| Company | Website | Country | Evidence URLs |
|---|---|---|---|
| Gamma UAB | gamma.lt | Lithuania | [Source](https://gamma.lt/product) |
`);

    expect(parsed.companies).toHaveLength(1);
    expect(parsed.companies[0].proposedRelevance).toBe('EXACT_PRODUCT');
    expect(parsed.companies[0].section).toBe('1. EXACT_PRODUCT — cladding suppliers');
  });

  it('reads the combined company/website/country column used by prior runs', () => {
    const parsed = parseResearchCandidates(`
## PRODUCT_CATEGORY

| Company · website · country | Documented activity |
|---|---|
| **Delta UAB** · \`delta.lt\` · Lithuania | Sells cladding. ([delta.lt](https://delta.lt/offer)) |
`);

    expect(parsed.companies).toHaveLength(1);
    expect(parsed.companies[0]).toMatchObject({
      name: 'Delta UAB',
      website: 'delta.lt',
      country: 'Lithuania',
      proposedRelevance: 'PRODUCT_CATEGORY',
    });
    expect(parsed.companies[0].evidenceUrls).toEqual([
      'https://delta.lt/offer',
    ]);
  });

  it('treats a Candidate column as the company column', () => {
    const parsed = parseResearchCandidates(`
## UNKNOWN — plausible leads

| Candidate | Website | Country | Evidence URLs |
|---|---|---|---|
| Lead One | lead-one.lt | Lithuania | [Source](https://lead-one.lt) |
| Lead Two | No standalone site verified | Lithuania | [Source](https://example.lt/lead-two) |
`);

    expect(parsed.companies).toHaveLength(2);
    expect(parsed.companies[0]).toMatchObject({
      name: 'Lead One',
      website: 'lead-one.lt',
      country: 'Lithuania',
      proposedRelevance: 'UNKNOWN',
    });
    expect(parsed.companies[1].name).toBe('Lead Two');
  });

  it('does not invent a classification for a table without a token', () => {
    const parsed = parseResearchCandidates(`
## Unclassified suppliers

| Company | Website | Country | Evidence URLs |
|---|---|---|---|
| Epsilon UAB | epsilon.lt | Lithuania | [Source](https://epsilon.lt) |
`);

    expect(parsed.companies).toEqual([]);
    expect(parsed.parse.tableRows).toBe(0);
  });

  it('counts a malformed candidate row without dropping readable rows', () => {
    const parsed = parseResearchCandidates(`
## UNKNOWN

| Company | Website | Country | Evidence URLs |
|---|---|---|---|
|  | missing.test | Lithuania | [Source](https://missing.test) |
| Zeta UAB | zeta.lt | Lithuania | [Source](https://zeta.lt) |
`);

    expect(parsed.companies).toHaveLength(1);
    expect(parsed.parse.unreadableRows).toBe(1);
    expect(parsed.warnings.join(' ')).toContain('could not be parsed');
  });

  it('reports an answer without any candidate table', () => {
    const parsed = parseResearchCandidates('A research summary without candidates.');

    expect(parsed.companies).toEqual([]);
    expect(parsed.warnings).toContain(
      'No candidate table was found in the model output.',
    );
  });

  it('reports an empty model answer without throwing', () => {
    const parsed = parseResearchCandidates('');

    expect(parsed.companies).toEqual([]);
    expect(parsed.warnings).toContain('No model text was returned.');
  });
});

describe('buildResearchResult', () => {
  it('never throws for malformed provider output and preserves the model text', () => {
    const built = buildResearchResult({
      response: { id: 'resp_bad', status: 'completed', output: 'not-an-array' },
      eventSearchCount: 3,
      startedAt: new Date('2026-12-09T10:00:00.000Z'),
      finishedAt: new Date('2026-12-09T10:00:05.000Z'),
    });

    expect(built.schemaVersion).toBe(2);
    expect(built.companies).toEqual([]);
    expect(built.summary).toBe('');
    expect(built.stats.searchCount).toBe(3);
    expect(built.stats.durationMs).toBe(5_000);
    expect(built.warnings).toContain('No model text was returned.');
  });

  it('uses the API-reported web-search count when the response provides it', () => {
    const built = buildResearchResult({
      response: {
        id: 'resp_1',
        status: 'completed',
        model: 'gpt-test',
        created_at: 1_700_000_000,
        completed_at: 1_700_000_010,
        output: [],
        usage: { input_tokens: 10, output_tokens: 5 },
        tool_usage: { web_search: { num_requests: 7 } },
      },
      eventSearchCount: 4,
      startedAt: new Date('2026-12-09T10:00:00.000Z'),
      finishedAt: new Date('2026-12-09T10:00:10.000Z'),
    });

    expect(built.stats.searchCount).toBe(7);
    expect(built.stats.model).toBe('gpt-test');
    expect(built.stats.usage).toEqual({ input_tokens: 10, output_tokens: 5 });
    expect(built.stats.responseCreatedAt).toBe('2023-11-14T22:13:20.000Z');
    expect(built.stats.responseCompletedAt).toBe('2023-11-14T22:13:30.000Z');
  });
});

type ActualArtifact = {
  label: string;
  path: string;
  total: number;
  byClass: Record<string, number>;
  searches: number;
  completed: boolean;
};

const ACTUAL_ARTIFACTS: readonly ActualArtifact[] = [
  {
    label: '2026-12-05 first run',
    path: resolve(
      HERE,
      '../src/modules/research/temp/03-research-response-12-05-19-34-15.json',
    ),
    total: 50,
    byClass: { EXACT_PRODUCT: 8, PRODUCT_CATEGORY: 33, UNKNOWN: 9 },
    searches: 45,
    completed: true,
  },
  {
    label: '2026-12-05 second run',
    path: resolve(
      HERE,
      '../src/modules/research/temp/03-research-response-12-05-20-47-19.json',
    ),
    total: 81,
    byClass: { EXACT_PRODUCT: 6, PRODUCT_CATEGORY: 62, UNKNOWN: 13 },
    searches: 45,
    completed: true,
  },
  {
    label: '2026-12-08 first run',
    path: resolve(
      HERE,
      '../src/modules/research/temp/03-research-response-12-08-11-02-03.json',
    ),
    total: 73,
    byClass: {
      EXACT_PRODUCT: 11,
      PRODUCT_CATEGORY: 45,
      POTENTIAL_BUYER: 17,
    },
    searches: 46,
    completed: true,
  },
  {
    label: '2026-12-08 second run',
    path: resolve(
      HERE,
      '../src/modules/research/temp/03-research-response-12-08-15-42-32.json',
    ),
    total: 74,
    byClass: {
      EXACT_PRODUCT: 12,
      PRODUCT_CATEGORY: 41,
      POTENTIAL_BUYER: 21,
    },
    searches: 40,
    completed: true,
  },
  {
    label: '2026-12-09 repeat run',
    path: resolve(
      HERE,
      '../src/modules/research/temp/03-research-response-12-09-12-27-13.json',
    ),
    total: 74,
    byClass: { EXACT_PRODUCT: 6, PRODUCT_CATEGORY: 61, UNKNOWN: 7 },
    searches: 48,
    completed: true,
  },
  {
    label: '2026-12-15 Spain run',
    path: resolve(
      HERE,
      '../src/modules/research/temp/03-research-response-12-15-13-45-15.json',
    ),
    total: 63,
    byClass: { EXACT_PRODUCT: 2, PRODUCT_CATEGORY: 44, UNKNOWN: 17 },
    searches: 30,
    completed: true,
  },
  {
    label: 'Experiment A / SOL',
    path: resolve(
      HERE,
      '../../../experiments/research-v2/experiment-a-openai-api-sol/artifacts/response.json',
    ),
    total: 74,
    byClass: { EXACT_PRODUCT: 6, PRODUCT_CATEGORY: 65, UNKNOWN: 3 },
    searches: 47,
    completed: true,
  },
  {
    label: 'original Experiment A / ASTRA',
    path: resolve(
      HERE,
      '../../../experiments/research-v2/experiment-a-openai-api/artifacts/response.json',
    ),
    total: 0,
    byClass: {},
    searches: 0,
    completed: false,
  },
];

describe('actual prior research responses', () => {
  for (const artifact of ACTUAL_ARTIFACTS) {
    // The raw responses are preserved local evidence under gitignored research
    // `temp/` directories or untracked experiment artifacts. Keep the check
    // when they are present and skip it in a clean checkout.
    const check = existsSync(artifact.path) ? it : it.skip;

    check(`parses ${artifact.label} without losing the answer`, async () => {
      const raw = JSON.parse(await readFile(artifact.path, 'utf8')) as unknown;
      const response =
        isRecord(raw) && Object.hasOwn(raw, 'response') ? raw.response : raw;

      const built = buildResearchResult({
        response,
        eventSearchCount: 0,
        startedAt: new Date('2026-12-09T10:00:00.000Z'),
        finishedAt: new Date('2026-12-09T10:20:00.000Z'),
      });

      expect(built.companies).toHaveLength(artifact.total);
      expect(counts(built.companies)).toEqual(artifact.byClass);
      expect(built.stats.searchCount).toBe(artifact.searches);
      expect(built.parse.candidateRows).toBe(artifact.total);

      if (artifact.completed) {
        expect(built.summary.length).toBeGreaterThan(0);
        expect(built.stats.model).toContain('gpt-6.2-');
      } else {
        expect(built.summary).toBe('');
        expect(built.warnings).toContain('Provider status: cancelled.');
      }
    });
  }
});
