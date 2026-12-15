/**
 * SDR-020 maintenance tool for Research V2 candidate loss.
 *
 * Reads the persisted original provider response, reparses it with the
 * application parser, and appends candidates that are absent from the existing
 * result without changing the order or fields of already persisted candidates.
 * This preserves sourceCompanyIndex-based downstream relationships. The update
 * is one guarded, transactional compare-and-set; repeating it is a no-op.
 *
 * Usage (after `npm run build --workspace @sdr-assistant/api`):
 *   node apps/api/scripts/recover-research-candidates.mjs preflight <researchId>
 *   node apps/api/scripts/recover-research-candidates.mjs recover <researchId>
 *   node apps/api/scripts/recover-research-candidates.mjs verify <researchId>
 */

import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import dotenv from 'dotenv';
import pg from 'pg';

const HERE = dirname(fileURLToPath(import.meta.url));
const API_ROOT = resolve(HERE, '..');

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

function candidateFields(candidate, label) {
  if (!isRecord(candidate)) {
    throw new Error(`${label} candidate is not an object.`);
  }

  if (typeof candidate.name !== 'string' || candidate.name.trim() === '') {
    throw new Error(`${label} candidate has no name.`);
  }

  if (typeof candidate.proposedRelevance !== 'string') {
    throw new Error(`${label} candidate has no proposed relevance.`);
  }

  for (const key of ['section', 'website', 'country']) {
    const value = candidate[key];

    if (value !== null && typeof value !== 'string') {
      throw new Error(`${label} candidate has an invalid ${key}.`);
    }
  }

  if (
    !Array.isArray(candidate.evidenceUrls) ||
    candidate.evidenceUrls.some((url) => typeof url !== 'string')
  ) {
    throw new Error(`${label} candidate has invalid evidence URLs.`);
  }

  return {
    section: candidate.section ?? null,
    name: candidate.name,
    website: candidate.website ?? null,
    country: candidate.country ?? null,
    proposedRelevance: candidate.proposedRelevance,
    evidenceUrls: candidate.evidenceUrls,
  };
}

function countByKey(items, keyOf) {
  const counts = new Map();

  for (const item of items) {
    const key = keyOf(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return counts;
}

/**
 * Builds the recovery target without altering existing candidate identities.
 * Returns `changed: false` when the result already contains every reparsed
 * candidate, which makes repeated recovery a no-op.
 */
export function planResearchCandidateRecovery({ existingResult, reparsedResult }) {
  if (!isRecord(existingResult)) {
    throw new Error('Existing research result is not an object.');
  }

  if (
    existingResult.schemaVersion !== 2 ||
    existingResult.completedThrough !== '01-llm-research'
  ) {
    throw new Error('Existing research result is not a Research V2 candidate result.');
  }

  if (
    !Array.isArray(existingResult.companies) ||
    !isRecord(existingResult.parse) ||
    !Array.isArray(existingResult.warnings)
  ) {
    throw new Error('Existing research result is incomplete.');
  }

  if (
    !isRecord(reparsedResult) ||
    !Array.isArray(reparsedResult.companies) ||
    !isRecord(reparsedResult.parse) ||
    !Array.isArray(reparsedResult.warnings)
  ) {
    throw new Error('Reparsed research result is incomplete.');
  }

  const existingFields = existingResult.companies.map((candidate) =>
    candidateFields(candidate, 'Existing'),
  );
  const reparsedFields = reparsedResult.companies.map((candidate) =>
    candidateFields(candidate, 'Reparsed'),
  );
  const existingKeys = existingFields.map((candidate) =>
    stableJson(candidate),
  );
  const reparsedKeys = reparsedFields.map((candidate) =>
    stableJson(candidate),
  );

  const remainingExisting = countByKey(existingKeys, (key) => key);
  const added = [];

  for (let index = 0; index < reparsedKeys.length; index += 1) {
    const key = reparsedKeys[index];
    const remaining = remainingExisting.get(key) ?? 0;

    if (remaining > 0) {
      remainingExisting.set(key, remaining - 1);
    } else {
      added.push(reparsedResult.companies[index]);
    }
  }

  const remainingReparsed = countByKey(reparsedKeys, (key) => key);
  const removed = [];

  for (let index = 0; index < existingKeys.length; index += 1) {
    const key = existingKeys[index];
    const remaining = remainingReparsed.get(key) ?? 0;

    if (remaining > 0) {
      remainingReparsed.set(key, remaining - 1);
    } else {
      removed.push(existingResult.companies[index]?.name ?? null);
    }
  }

  if (removed.length > 0) {
    const labels = removed
      .slice(0, 10)
      .map((name) => (typeof name === 'string' ? name : '(unnamed)'))
      .join(', ');

    throw new Error(
      `Existing candidates are not present in the reparsed result (${removed.length}: ${labels}${removed.length > 10 ? ', …' : ''}).`,
    );
  }

  const targetCompanies = [...existingResult.companies, ...added];
  const targetResult = {
    ...existingResult,
    companies: targetCompanies,
    parse: reparsedResult.parse,
    warnings: [...reparsedResult.warnings],
  };
  const changed =
    stableJson(existingResult.companies) !== stableJson(targetCompanies) ||
    stableJson(existingResult.parse) !== stableJson(reparsedResult.parse) ||
    stableJson(existingResult.warnings) !== stableJson(reparsedResult.warnings);

  return {
    changed,
    targetResult,
    added,
    removed: [],
    existingCount: existingResult.companies.length,
    reparsedCount: reparsedResult.companies.length,
    addedCount: added.length,
    targetCount: targetCompanies.length,
  };
}

function summarizePlan(plan) {
  return {
    changed: plan.changed,
    existingCount: plan.existingCount,
    reparsedCount: plan.reparsedCount,
    addedCount: plan.addedCount,
    removedCount: plan.removed.length,
    targetCount: plan.targetCount,
    addedNames: plan.added.map((candidate) => candidate.name),
  };
}

function countRelevance(companies) {
  const counts = {};

  for (const company of companies) {
    const key = String(company?.proposedRelevance);
    counts[key] = (counts[key] ?? 0) + 1;
  }

  return counts;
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

function reparse(buildResearchResult, rawResponse, existingResult) {
  return buildResearchResult({
    response: rawResponse,
    eventSearchCount:
      typeof existingResult?.stats?.searchCount === 'number'
        ? existingResult.stats.searchCount
        : 0,
    startedAt: new Date(0),
    finishedAt: new Date(0),
  });
}

async function connect() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured.');
  }

  const client = new pg.Client({ connectionString });
  await client.connect();

  return client;
}

async function readDependencies(client, researchId) {
  const tables = [
    ['research_stage_01_results', 'jobId'],
    ['research_stage_02_results', 'jobId'],
    ['research_stage_03_results', 'jobId'],
    ['research_communication_settings', 'researchId'],
    ['research_recipients', 'researchId'],
    ['research_recipient_checks', 'researchId'],
    ['research_attachments', 'researchId'],
    ['research_test_email_sends', 'researchId'],
    ['research_first_contact_executions', 'researchId'],
    ['communication_replies', 'researchId'],
    ['communication_semantic_assessments', 'researchId'],
    ['lead_qualification_runs', 'researchId'],
  ];
  const counts = {};

  for (const [table, column] of tables) {
    const result = await client.query(
      `select count(*)::int as count from ${table} where "${column}" = $1`,
      [researchId],
    );
    counts[table] = result.rows[0].count;
  }

  return counts;
}

async function preflight(client, researchId) {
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
  const reparsed = reparse(buildResearchResult, row.rawResponse, row.result);
  const plan = planResearchCandidateRecovery({
    existingResult: row.result,
    reparsedResult: reparsed,
  });

  return {
    researchId: row.id,
    country: row.country,
    status: row.status,
    existingRelevance: countRelevance(row.result.companies),
    reparsedRelevance: countRelevance(reparsed.companies),
    reparsedWarnings: reparsed.warnings,
    reparsedParse: reparsed.parse,
    dependencies: await readDependencies(client, researchId),
    plan: summarizePlan(plan),
  };
}

async function recover(client, researchId) {
  const buildResearchResult = await loadParser();
  let committed = false;

  try {
    await client.query('BEGIN');
    const rows = (
      await client.query(
        `select id, status, result, "rawResponse"
           from researches where id = $1 for update`,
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

    const reparsed = reparse(buildResearchResult, row.rawResponse, row.result);
    const plan = planResearchCandidateRecovery({
      existingResult: row.result,
      reparsedResult: reparsed,
    });

    if (!plan.changed) {
      await client.query('COMMIT');
      committed = true;

      return {
        researchId,
        status: 'unchanged',
        ...summarizePlan(plan),
      };
    }

    const updated = await client.query(
      `UPDATE researches
          SET result = $2::jsonb
        WHERE id = $1
          AND status = 'COMPLETED'
          AND result = $3::jsonb`,
      [
        researchId,
        JSON.stringify(plan.targetResult),
        JSON.stringify(row.result),
      ],
    );

    if (updated.rowCount !== 1) {
      throw new Error(`Guarded UPDATE affected ${updated.rowCount} rows.`);
    }

    const after = (
      await client.query(
        'select result, "rawResponse" from researches where id = $1',
        [researchId],
      )
    ).rows[0];

    if (stableJson(after.result) !== stableJson(plan.targetResult)) {
      throw new Error('Persisted result does not match the recovery target.');
    }

    if (stableJson(after.rawResponse) !== stableJson(row.rawResponse)) {
      throw new Error('Persisted rawResponse changed unexpectedly.');
    }

    await client.query('COMMIT');
    committed = true;

    return {
      researchId,
      status: 'recovered',
      ...summarizePlan(plan),
      afterRelevance: countRelevance(after.result.companies),
    };
  } catch (error) {
    if (!committed) {
      await client.query('ROLLBACK').catch(() => {});
    }

    throw error;
  }
}

async function verify(client, researchId) {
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

  if (row.rawResponse === null) {
    throw new Error(`Research ${researchId} has no persisted rawResponse.`);
  }

  const buildResearchResult = await loadParser();
  const reparsed = reparse(buildResearchResult, row.rawResponse, row.result);
  const plan = planResearchCandidateRecovery({
    existingResult: row.result,
    reparsedResult: reparsed,
  });

  if (plan.changed) {
    throw new Error('Research still has recoverable candidate loss.');
  }

  return {
    researchId: row.id,
    country: row.country,
    status: row.status,
    candidateCount: row.result.companies.length,
    reparsedCount: reparsed.companies.length,
    relevance: countRelevance(row.result.companies),
    parse: row.result.parse,
    warnings: row.result.warnings,
  };
}

async function main() {
  const mode = process.argv[2];
  const researchId = process.argv[3];

  if (!['preflight', 'recover', 'verify'].includes(mode ?? '')) {
    throw new Error(
      'Usage: node recover-research-candidates.mjs <preflight|recover|verify> <researchId>',
    );
  }

  if (!researchId) {
    throw new Error('A research id is required.');
  }

  dotenv.config({ path: resolve(API_ROOT, '.env') });
  const client = await connect();

  try {
    const output =
      mode === 'preflight'
        ? await preflight(client, researchId)
        : mode === 'recover'
          ? await recover(client, researchId)
          : await verify(client, researchId);

    console.log(JSON.stringify(output, null, 2));
  } finally {
    await client.end();
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
