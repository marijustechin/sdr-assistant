/**
 * Read-only SDR-020 verification for one recovered Research V2 result.
 *
 * Checks the persisted result against the persisted original response, the
 * published Stage 05 relationships, the running API and the rendered research
 * page. It never writes to the database.
 *
 * Usage (after `npm run build --workspace @sdr-assistant/api`):
 *   node apps/api/scripts/verify-research-recovery.mjs <researchId>
 */

import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import dotenv from 'dotenv';
import pg from 'pg';

import { planResearchCandidateRecovery } from './recover-research-candidates.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const API_ROOT = resolve(HERE, '..');

const API_URL = process.env.SDR020_API_URL ?? 'http://127.0.0.1:4000';
const WEB_URL = process.env.SDR020_WEB_URL ?? 'http://127.0.0.1:3000';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stableJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableJson(entry)).join(',')}]`;
  }

  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
      .join(',')}}`;
  }

  return JSON.stringify(value ?? null);
}

function sha256(value) {
  return createHash('sha256').update(stableJson(value)).digest('hex');
}

function countRelevance(companies) {
  const counts = {};

  for (const company of companies) {
    const key = String(company?.proposedRelevance);
    counts[key] = (counts[key] ?? 0) + 1;
  }

  return counts;
}

function decodeHtml(value) {
  const named = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };

  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    const lower = code.toLowerCase();

    if (Object.hasOwn(named, lower)) {
      return named[lower];
    }

    if (lower.startsWith('#x')) {
      return String.fromCodePoint(Number.parseInt(lower.slice(2), 16));
    }

    if (lower.startsWith('#')) {
      return String.fromCodePoint(Number.parseInt(lower.slice(1), 10));
    }

    return match;
  });
}

function stripHtml(html) {
  return decodeHtml(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

async function loadParser() {
  const parserModule = await import(
    pathToFileURL(
      resolve(
        API_ROOT,
        'dist/modules/research/stages/01-llm-research/research.result.js',
      ),
    ).href
  );

  return parserModule.buildResearchResult;
}

async function main() {
  const researchId = process.argv[2];

  if (!researchId) {
    throw new Error(
      'Usage: node verify-research-recovery.mjs <researchId>',
    );
  }

  dotenv.config({ path: resolve(API_ROOT, '.env') });
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured.');
  }

  const client = new pg.Client({ connectionString });
  await client.connect();

  try {
    const rows = (
      await client.query(
        `select id, country, status, result, "rawResponse"
           from researches where id = $1`,
        [researchId],
      )
    ).rows;
    const row = rows[0];

    if (!row) {
      throw new Error(`Research ${researchId} was not found.`);
    }

    if (row.status !== 'COMPLETED') {
      throw new Error(`Research ${researchId} is not COMPLETED.`);
    }

    if (row.rawResponse === null) {
      throw new Error(`Research ${researchId} has no persisted rawResponse.`);
    }

    const buildResearchResult = await loadParser();
    const reparsed = buildResearchResult({
      response: row.rawResponse,
      eventSearchCount:
        typeof row.result?.stats?.searchCount === 'number'
          ? row.result.stats.searchCount
          : 0,
      startedAt: new Date(0),
      finishedAt: new Date(0),
    });
    const plan = planResearchCandidateRecovery({
      existingResult: row.result,
      reparsedResult: reparsed,
    });

    if (plan.changed) {
      throw new Error(
        `Research ${researchId} still has recoverable candidate loss (added ${plan.addedCount}).`,
      );
    }

    if (row.result.companies.length !== reparsed.companies.length) {
      throw new Error('Persisted candidate count does not match the reparsed result.');
    }

    const relevance = countRelevance(row.result.companies);
    const reparsedRelevance = countRelevance(reparsed.companies);

    if (stableJson(relevance) !== stableJson(reparsedRelevance)) {
      throw new Error('Persisted relevance distribution does not match the reparsed result.');
    }

    if (stableJson(row.result.parse) !== stableJson(reparsed.parse)) {
      throw new Error('Persisted parse diagnostics do not match the reparsed result.');
    }

    const runRows = (
      await client.query(
        `select id, status, "publishedAt", "companyCount"
           from lead_qualification_runs
          where "researchId" = $1
          order by "createdAt"`,
        [researchId],
      )
    ).rows;
    const downstreamRuns = [];

    for (const run of runRows) {
      const resultRows = (
        await client.query(
          `select "sourceCompanyIndex", "companyName"
             from lead_qualification_results
            where "runId" = $1
            order by "sourceCompanyIndex"`,
          [run.id],
        )
      ).rows;

      for (const runResult of resultRows) {
        const company = row.result.companies[runResult.sourceCompanyIndex];

        if (!company) {
          throw new Error(
            `Downstream run ${run.id} references missing candidate index ${runResult.sourceCompanyIndex}.`,
          );
        }

        if (
          typeof runResult.companyName === 'string' &&
          runResult.companyName !== company.name
        ) {
          throw new Error(
            `Downstream run ${run.id} company name no longer matches candidate index ${runResult.sourceCompanyIndex}.`,
          );
        }
      }

      downstreamRuns.push({
        id: run.id,
        status: run.status,
        publishedAt: run.publishedAt,
        companyCount: run.companyCount,
        resultCount: resultRows.length,
        maxSourceCompanyIndex:
          resultRows.length === 0
            ? null
            : resultRows[resultRows.length - 1].sourceCompanyIndex,
        relationshipsMatch: true,
      });
    }

    const apiResponse = await fetch(
      `${API_URL}/research/${encodeURIComponent(researchId)}`,
      { signal: AbortSignal.timeout(10_000) },
    );

    if (!apiResponse.ok) {
      throw new Error(`API returned HTTP ${apiResponse.status}.`);
    }

    const apiPayload = await apiResponse.json();
    const apiCompanies = apiPayload?.result?.companies;

    if (!Array.isArray(apiCompanies)) {
      throw new Error('API payload has no Research V2 candidate list.');
    }

    if (stableJson(apiCompanies) !== stableJson(row.result.companies)) {
      throw new Error('API candidate list does not match the persisted result.');
    }

    const webResponse = await fetch(
      `${WEB_URL}/researches/${encodeURIComponent(researchId)}`,
      { signal: AbortSignal.timeout(20_000) },
    );

    if (!webResponse.ok) {
      throw new Error(`Web page returned HTTP ${webResponse.status}.`);
    }

    const html = await webResponse.text();
    const visibleText = stripHtml(html);
    const countLabel = `${row.result.companies.length} candidate${row.result.companies.length === 1 ? '' : 's'}`;

    if (!visibleText.includes(countLabel)) {
      throw new Error(`Rendered research page does not show "${countLabel}".`);
    }

    const missingCompanyNames = row.result.companies
      .map((company) => company.name)
      .filter((name) => !visibleText.includes(name));

    if (missingCompanyNames.length > 0) {
      throw new Error(
        `Rendered research page is missing ${missingCompanyNames.length} candidate name(s).`,
      );
    }

    const sections = [
      ...new Set(
        row.result.companies
          .map((company) => company.section)
          .filter((section) => typeof section === 'string'),
      ),
    ];
    const missingSections = sections.filter(
      (section) => !visibleText.includes(section),
    );

    if (missingSections.length > 0) {
      throw new Error(
        `Rendered research page is missing ${missingSections.length} candidate section heading(s).`,
      );
    }

    console.log(
      JSON.stringify(
        {
          researchId,
          country: row.country,
          status: row.status,
          candidateCount: row.result.companies.length,
          reparsedCount: reparsed.companies.length,
          addedCount: plan.addedCount,
          removedCount: plan.removed.length,
          relevance,
          parse: row.result.parse,
          warnings: row.result.warnings,
          rawResponseSha256: sha256(row.rawResponse),
          resultSha256: sha256(row.result),
          downstreamRuns,
          api: {
            url: `${API_URL}/research/${researchId}`,
            candidateCount: apiCompanies.length,
            matchesPersistedResult: true,
          },
          ui: {
            url: `${WEB_URL}/researches/${researchId}`,
            candidateCountLabel: countLabel,
            candidateNamesFound: row.result.companies.length,
            sectionHeadingsFound: sections.length,
          },
        },
        null,
        2,
      ),
    );
    console.log('PASS: SDR-020 research candidate recovery verified');
  } finally {
    await client.end();
  }
}

await main();
