import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaService } from '../dist/modules/prisma/prisma.service.js';

dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env'),
});

const RESEARCH_ID = 'cmww8smxb0000z4swhooukamv';
const API = 'http://127.0.0.1:4000';

async function json(path) {
  const response = await fetch(`${API}${path}`);
  assert.equal(response.status, 200, `${path} returned ${response.status}`);
  return response.json();
}

function content(row) {
  return {
    sourceCompanyIndex: row.sourceCompanyIndex,
    sourceCompanyKey: row.sourceCompanyKey,
    domain: row.domain,
    companyName: row.companyName,
    legalName: row.legalName,
    country: row.country,
    profileHash: row.profileHash,
    decision: row.decision,
    primaryExclusionReason: row.primaryExclusionReason,
    exclusionReasons: row.exclusionReasons,
    technicalFailure: row.technicalFailure,
    checks: row.checks,
    contacts: row.contacts,
    evidenceSources: row.evidenceSources,
    metadata: row.metadata,
  };
}

const prisma = new PrismaService();
try {
  const published = await json(
    `/research/${RESEARCH_ID}/lead-qualification/published`,
  );
  assert.equal(published.status, 'COMPLETED');
  assert.equal(published.companyCount, 77);
  assert.equal(published.processedCount, 77);
  assert.equal(published.acceptedCount, 71);
  assert.equal(published.excludedCount, 6);
  assert.equal(published.usage.fetches, 262);
  assert.equal(published.usage.searches, 11);

  const newRunRecord = await prisma.leadQualificationRun.findUnique({
    where: { id: published.id },
  });
  assert.ok(newRunRecord);
  const storedUsage = newRunRecord.usage;
  assert.equal(storedUsage.inherited.resultCount, 68);
  assert.equal(storedUsage.inherited.fetches, 219);
  assert.equal(storedUsage.inherited.searches, 3);
  assert.equal(storedUsage.reprocessed.resultCount, 9);
  assert.equal(storedUsage.reprocessed.fetches, 43);
  assert.equal(storedUsage.reprocessed.searches, 8);
  assert.equal(storedUsage.reusedResultDomains.length, 68);
  assert.equal(storedUsage.reprocessedResultDomains.length, 9);

  const oldRun = await prisma.leadQualificationRun.findUnique({
    where: { id: 'cmwyvnwy000006osw2ydl32zx' },
  });
  assert.ok(oldRun);
  assert.equal(oldRun.publishedAt, null);
  assert.notEqual(oldRun.supersededAt, null);
  const oldRows = await prisma.leadQualificationResult.findMany({
    where: { runId: oldRun.id },
    orderBy: { sourceCompanyIndex: 'asc' },
  });
  assert.equal(oldRows.length, 77);
  assert.equal(oldRows.filter((row) => row.decision === 'ACCEPTED').length, 68);
  assert.equal(oldRows.filter((row) => row.decision === 'EXCLUDED').length, 9);

  const newRows = await prisma.leadQualificationResult.findMany({
    where: { runId: published.id },
    orderBy: { sourceCompanyIndex: 'asc' },
  });
  assert.equal(newRows.length, 77);
  const newByDomain = new Map(newRows.map((row) => [row.domain, row]));
  const oldByDomain = new Map(oldRows.map((row) => [row.domain, row]));

  const oldAccepted = oldRows.filter((row) => row.decision === 'ACCEPTED');
  for (const oldRow of oldAccepted) {
    const newRow = newByDomain.get(oldRow.domain);
    assert.ok(newRow, `Missing copied result for ${oldRow.domain}`);
    assert.deepEqual(content(newRow), content(oldRow));
  }

  const dailylentes = newByDomain.get('dailylentes.eu');
  assert.equal(dailylentes.decision, 'EXCLUDED');
  assert.equal(dailylentes.primaryExclusionReason, 'EMAIL_NOT_FOUND');
  assert.equal(dailylentes.contacts.emails.length, 0);
  assert.equal(
    dailylentes.metadata.contactDiscovery.emails.filter(
      (email) => email.value === 'info@plastikinesdailylentes.lt',
    )[0].ownership,
    'uncertain',
  );

  const inowood = newByDomain.get('inowood.lt');
  assert.equal(inowood.decision, 'ACCEPTED');
  assert.deepEqual(
    inowood.contacts.emails.map((email) => email.value),
    ['info@inowood.lt'],
  );
  assert.equal(
    inowood.metadata.contactDiscovery.emails.filter(
      (email) => email.value === 'info@1551.info',
    )[0].ownership,
    'uncertain',
  );

  assert.equal(newByDomain.get('thermory.com').decision, 'EXCLUDED');
  assert.equal(
    newByDomain.get('thermory.com').primaryExclusionReason,
    'COUNTRY_MISMATCH',
  );
  assert.equal(newByDomain.get('linkedinwoodwork.com').decision, 'EXCLUDED');
  assert.equal(
    newByDomain.get('linkedinwoodwork.com').primaryExclusionReason,
    'COUNTRY_MISMATCH',
  );
  assert.equal(newByDomain.get('pirtiesbites.lt').decision, 'ACCEPTED');
  assert.equal(
    newByDomain.get('vilniausmedienoscentras.lt').decision,
    'ACCEPTED',
  );

  const acceptedApi = await json(
    `/lead-qualification-runs/${published.id}/results?decision=ACCEPTED&limit=100`,
  );
  const excludedApi = await json(
    `/lead-qualification-runs/${published.id}/results?decision=EXCLUDED&limit=100`,
  );
  assert.equal(acceptedApi.items.length, 71);
  assert.equal(excludedApi.items.length, 6);
  assert.equal(acceptedApi.nextCursor, null);
  assert.equal(excludedApi.nextCursor, null);

  const finalUsable = newRows.reduce(
    (sum, row) =>
      sum +
      (row.metadata.contactDiscovery.emails ?? []).filter(
        (email) => email.ownership === 'usable',
      ).length,
    0,
  );
  const finalAcceptedUsable = acceptedApi.items.reduce(
    (sum, row) =>
      sum +
      (row.metadata.contactDiscovery.emails ?? []).filter(
        (email) => email.ownership === 'usable',
      ).length,
    0,
  );
  assert.equal(finalUsable, 186);
  assert.equal(finalAcceptedUsable, 138);

  process.stdout.write(
    `${JSON.stringify(
      {
        publishedRunId: published.id,
        supersededRunId: oldRun.id,
        counts: {
          retained: published.acceptedCount,
          excluded: published.excludedCount,
          missing: newRows.filter(
            (row) => row.primaryExclusionReason === 'EMAIL_NOT_FOUND',
          ).length,
          foreign: newRows.filter(
            (row) => row.primaryExclusionReason === 'COUNTRY_MISMATCH',
          ).length,
          retainedUsable: finalAcceptedUsable,
          allUsable: finalUsable,
        },
        usage: storedUsage,
        copiedRetainedRows: oldAccepted.length,
        dailylentes: {
          decision: dailylentes.decision,
          reason: dailylentes.primaryExclusionReason,
          uncertainEmail: 'info@plastikinesdailylentes.lt',
        },
        inowood: {
          decision: inowood.decision,
          contacts: inowood.contacts.emails.map((email) => email.value),
          operatorEmailOwnership: 'uncertain',
        },
      },
      null,
      2,
    )}\n`,
  );
} finally {
  await prisma.$disconnect();
}

