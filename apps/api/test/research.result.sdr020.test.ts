import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  buildResearchResult,
  parseResearchCandidates,
} from '../src/modules/research/stages/01-llm-research/research.result.js';
import { planResearchCandidateRecovery } from '../scripts/recover-research-candidates.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

const SPANISH_RESPONSE = JSON.parse(
  readFileSync(
    resolve(HERE, 'fixtures/research-v2-spanish-response.json'),
    'utf8',
  ),
) as unknown;

const MISSING_SPANISH_CANDIDATES = [
  'Humana Fundación Pueblo para Pueblo',
  'Moda re-',
  'Koopera / Koopera Mediterránea',
  'Formació i Treball / Botiga Amiga',
  'Solidança Treball / Circular Second Hand',
  'Roba Amiga',
  'Arroupa',
  'Retextil',
  'Arropa Valencia',
  'A Todo Trapo Zaragoza / Latido Verde',
  'Recumadrid',
  'Fundación Traperos de Emaús Navarra',
  'Fundació Deixalles',
  'Reciclajes Textiles Solidarios / Retexsol',
  'New Percentil',
] as const;

const MISSING_SPANISH_CANDIDATE_NAMES = new Set<string>(
  MISSING_SPANISH_CANDIDATES,
);

function counts(companies: readonly { proposedRelevance: string }[]) {
  const result: Record<string, number> = {};

  for (const company of companies) {
    result[company.proposedRelevance] =
      (result[company.proposedRelevance] ?? 0) + 1;
  }

  return result;
}

function buildSpanishResult() {
  return buildResearchResult({
    response: SPANISH_RESPONSE,
    eventSearchCount: 0,
    startedAt: new Date('2026-12-15T09:45:26.000Z'),
    finishedAt: new Date('2026-12-15T09:51:51.221Z'),
  });
}

describe('SDR-020 Spanish research candidate loss', () => {
  it('parses all 63 candidates from the persisted Spanish response', () => {
    const built = buildSpanishResult();

    expect(built.companies).toHaveLength(63);
    expect(counts(built.companies)).toEqual({
      EXACT_PRODUCT: 2,
      PRODUCT_CATEGORY: 44,
      UNKNOWN: 17,
    });
    expect(built.parse.candidateRows).toBe(63);
  });

  it('preserves the 15 omitted reuse-operator candidates and their fields', () => {
    const built = buildSpanishResult();
    const recovered = built.companies.filter((company) =>
      MISSING_SPANISH_CANDIDATES.includes(
        company.name as (typeof MISSING_SPANISH_CANDIDATES)[number],
      ),
    );

    expect(recovered).toHaveLength(15);
    expect(new Set(recovered.map((company) => company.name))).toEqual(
      new Set(MISSING_SPANISH_CANDIDATES),
    );
    expect(recovered.every((company) => company.country === 'Spain')).toBe(true);
    expect(
      recovered.every(
        (company) => company.section === 'Reuse operators and retailers with sorting or central distribution',
      ),
    ).toBe(true);
    expect(
      recovered.every((company) => company.proposedRelevance === 'PRODUCT_CATEGORY'),
    ).toBe(true);
    expect(recovered.every((company) => company.evidenceUrls.length > 0)).toBe(
      true,
    );
  });

  it('recognises a structurally valid Company or operator header', () => {
    const parsed = parseResearchCandidates(`
## PRODUCT_CATEGORY

| Company or operator | Website | Country | Evidence URLs and findings | Proposed relevance |
|---|---|---|---|---|
| Operator One | [one.example](https://one.example/) | Spain | [Source](https://one.example/evidence) | \`PRODUCT_CATEGORY\` |
`);

    expect(parsed.companies).toHaveLength(1);
    expect(parsed.companies[0]).toMatchObject({
      name: 'Operator One',
      website: '[one.example](https://one.example/)',
      country: 'Spain',
      proposedRelevance: 'PRODUCT_CATEGORY',
      section: 'PRODUCT_CATEGORY',
    });
    expect(parsed.companies[0].evidenceUrls).toEqual([
      'https://one.example/evidence',
    ]);
  });

  it('processes multiple candidate tables with different headers across paragraphs', () => {
    const parsed = parseResearchCandidates(`
## 1. EXACT_PRODUCT — direct suppliers

The first explanatory paragraph separates the heading from its table.

| Company name | Website | Country | Evidence URLs and findings | Proposed relevance |
|---|---|---|---|---|
| Alpha UAB | alpha.example | Lithuania | [Source](https://alpha.example/evidence) | \`EXACT_PRODUCT\` |

The next paragraph introduces a table with a different company heading.

| Company / operator | Website | Country | Evidence URLs and findings | Proposed relevance |
|---|---|---|---|---|
| Beta UAB | beta.example | Lithuania | [Source](https://beta.example/evidence) | \`PRODUCT_CATEGORY\` |

## UNKNOWN — additional leads

Another explanatory paragraph.

| Operator | Website | Country | Evidence URLs and findings | Proposed relevance |
|---|---|---|---|---|
| Gamma UAB | gamma.example | Lithuania | [Source](https://gamma.example/evidence) | \`UNKNOWN\` |
`);

    expect(parsed.companies.map((company) => company.name)).toEqual([
      'Alpha UAB',
      'Beta UAB',
      'Gamma UAB',
    ]);
    expect(
      parsed.companies.map((company) => company.proposedRelevance),
    ).toEqual(['EXACT_PRODUCT', 'PRODUCT_CATEGORY', 'UNKNOWN']);
    expect(parsed.companies.map((company) => company.section)).toEqual([
      '1. EXACT_PRODUCT — direct suppliers',
      '1. EXACT_PRODUCT — direct suppliers',
      'UNKNOWN — additional leads',
    ]);
    expect(parsed.parse).toEqual({
      tableRows: 3,
      candidateRows: 3,
      unreadableRows: 0,
      candidateTables: 3,
      unparsedCandidateTables: 0,
    });
    expect(parsed.warnings).toEqual([]);
  });

  it('does not interpret unrelated Markdown tables as candidate lists', () => {
    const parsed = parseResearchCandidates(`
## PRODUCT_CATEGORY

| Company | Website | Country | Evidence URLs | Proposed relevance |
|---|---|---|---|---|
| Alpha UAB | alpha.example | Lithuania | [Source](https://alpha.example/evidence) | \`PRODUCT_CATEGORY\` |

| Metric | Value |
|---|---|
| Total searches | 30 |
| Average duration | 6 minutes |

| Source | URL | Notes |
|---|---|---|
| Directory | https://directory.example | Unrelated |
`);

    expect(parsed.companies).toHaveLength(1);
    expect(parsed.parse.candidateTables).toBe(1);
    expect(parsed.parse.unparsedCandidateTables).toBe(0);
    expect(parsed.warnings).toEqual([]);
  });

  it('reports malformed candidate-like tables and unreadable rows with reasons', () => {
    const parsed = parseResearchCandidates(`
## Additional notes

| Vendor name | Website | Country | Evidence URLs | Proposed relevance |
|---|---|---|---|---|
| Unrecognised One | one.example | Spain | [Source](https://one.example/evidence) | \`PRODUCT_CATEGORY\` |

| Company | Website | Country | Evidence URLs | Proposed relevance |
|---|---|---|---|---|
|  | missing-name.example | Spain | [Source](https://missing-name.example/evidence) | \`PRODUCT_CATEGORY\` |
| Missing Relevance UAB | missing-relevance.example | Spain | [Source](https://missing-relevance.example/evidence) |  |
| Valid UAB | valid.example | Spain | [Source](https://valid.example/evidence) | \`UNKNOWN\` |

| Company | Website | Country | Evidence URLs |
|---|---|---|---|
| Unclassified UAB | unclassified.example | Spain | [Source](https://unclassified.example/evidence) |
`);

    expect(parsed.companies).toHaveLength(1);
    expect(parsed.companies[0].name).toBe('Valid UAB');
    expect(parsed.parse).toEqual({
      tableRows: 3,
      candidateRows: 1,
      unreadableRows: 2,
      candidateTables: 1,
      unparsedCandidateTables: 2,
    });
    expect(parsed.warnings.join(' ')).toContain('candidate-like table');
    expect(parsed.warnings.join(' ')).toContain(
      'no recognised company column',
    );
    expect(parsed.warnings.join(' ')).toContain(
      'no proposed relevance column or classified section heading',
    );
    expect(parsed.warnings.join(' ')).toContain('could not be parsed');
    expect(parsed.warnings.join(' ')).toContain('missing company name (1)');
    expect(parsed.warnings.join(' ')).toContain(
      'missing or unrecognised proposed relevance (1)',
    );
  });
});

describe('SDR-020 candidate recovery', () => {
  function reparsedSpanishResult() {
    return buildSpanishResult();
  }

  function existingSpanishResult() {
    const reparsed = reparsedSpanishResult();
    const companies = reparsed.companies.filter(
      (company) => !MISSING_SPANISH_CANDIDATE_NAMES.has(company.name),
    );

    expect(companies).toHaveLength(48);
    expect(counts(companies)).toEqual({
      EXACT_PRODUCT: 2,
      PRODUCT_CATEGORY: 29,
      UNKNOWN: 17,
    });

    return {
      ...reparsed,
      companies,
      parse: { tableRows: 48, candidateRows: 48, unreadableRows: 0 },
    };
  }

  it('appends missing candidates without reordering or changing existing identities', () => {
    const existing = existingSpanishResult();
    const reparsed = reparsedSpanishResult();
    const plan = planResearchCandidateRecovery({
      existingResult: existing,
      reparsedResult: reparsed,
    });

    expect(plan.changed).toBe(true);
    expect(plan.addedCount).toBe(15);
    expect(plan.reparsedCount).toBe(63);
    expect(plan.targetCount).toBe(63);
    expect(plan.targetResult.companies.slice(0, 48)).toEqual(
      existing.companies,
    );
    expect(
      plan.targetResult.companies
        .slice(48)
        .map((company) => company.name),
    ).toEqual(
      reparsed.companies
        .filter((company) =>
          MISSING_SPANISH_CANDIDATE_NAMES.has(company.name),
        )
        .map((company) => company.name),
    );
    expect(plan.targetResult.parse).toEqual(reparsed.parse);
    expect(plan.targetResult.warnings).toEqual(reparsed.warnings);
    expect(plan.targetResult.summary).toBe(existing.summary);
    expect(plan.targetResult.stats).toEqual(existing.stats);
    expect(counts(plan.targetResult.companies)).toEqual({
      EXACT_PRODUCT: 2,
      PRODUCT_CATEGORY: 44,
      UNKNOWN: 17,
    });
    expect(
      new Set(plan.targetResult.companies.map((company) => company.name)).size,
    ).toBe(63);
  });

  it('is idempotent when recovery is repeated', () => {
    const existing = existingSpanishResult();
    const reparsed = reparsedSpanishResult();
    const first = planResearchCandidateRecovery({
      existingResult: existing,
      reparsedResult: reparsed,
    });
    const second = planResearchCandidateRecovery({
      existingResult: first.targetResult,
      reparsedResult: reparsed,
    });

    expect(second.changed).toBe(false);
    expect(second.addedCount).toBe(0);
    expect(second.removed).toEqual([]);
    expect(second.targetResult.companies).toEqual(
      first.targetResult.companies,
    );
    expect(second.targetResult.companies).toHaveLength(63);
  });

  it('refuses to alter an existing candidate identity', () => {
    const existing = existingSpanishResult();
    const reparsed = reparsedSpanishResult();
    const companies = [...existing.companies];
    companies[0] = {
      ...companies[0],
      name: `${companies[0].name} changed`,
    };

    expect(() =>
      planResearchCandidateRecovery({
        existingResult: { ...existing, companies },
        reparsedResult: reparsed,
      }),
    ).toThrow('not present in the reparsed result');
  });
});
