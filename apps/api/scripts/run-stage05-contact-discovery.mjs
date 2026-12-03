import dotenv from 'dotenv';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaService } from '../dist/modules/prisma/prisma.service.js';
import { PrismaQualificationStore } from '../dist/modules/lead-qualification/lead-qualification.repository.js';
import { createLiveContactDiscoveryPipeline } from '../dist/modules/contact-discovery-pipeline/contact-discovery.live.js';
import { ContactDiscoveryRuntime } from '../dist/modules/contact-discovery-pipeline/contact-discovery.runtime.js';
import { CONTACT_DISCOVERY_VERSION } from '../dist/modules/contact-discovery-pipeline/contact-discovery.qualifier.js';

dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env'),
});

const RESEARCH_ID = 'cmww8smxb0000z4swhooukamv';

function fingerprint(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

const prisma = new PrismaService();
try {
  const researchBefore = await prisma.research.findUnique({
    where: { id: RESEARCH_ID },
    select: { result: true, updatedAt: true },
  });
  if (researchBefore === null) throw new Error('Research not found.');
  const researchFingerprintBefore = fingerprint(researchBefore.result);

  const active = await prisma.leadQualificationRun.count({
    where: { researchId: RESEARCH_ID, status: { in: ['QUEUED', 'RUNNING'] } },
  });
  if (active !== 0) throw new Error('An active Stage 05 run already exists.');

  const store = new PrismaQualificationStore(prisma);
  const pipeline = createLiveContactDiscoveryPipeline();
  const runtime = new ContactDiscoveryRuntime(store, pipeline);
  const run = await runtime.start(RESEARCH_ID, {
    idempotencyKey: 'contact-discovery-v1-live-20261127',
    autoStart: false,
  });
  process.stdout.write(
    `${JSON.stringify({
      phase: 'started',
      runId: run.id,
      status: run.status,
      version: CONTACT_DISCOVERY_VERSION,
      companyCount: run.companyCount,
    })}\n`,
  );

  const completed = await runtime.execute(run.id);
  const results = await store.findResultsForRun(run.id);
  if (results.length !== 77) {
    throw new Error(`Expected 77 persisted results, found ${results.length}.`);
  }

  let companiesWithUsableEmail = 0;
  let usablePairs = 0;
  let partnerPairs = 0;
  let httpFetches = 0;
  let exaQueries = 0;
  let exaResults = 0;
  let exaPages = 0;
  let homepageAttempts = 0;
  let contactPages = 0;
  let technicalFailures = 0;
  for (const result of results) {
    const metadata = result.metadata.contactDiscovery;
    if (metadata === undefined) {
      technicalFailures += 1;
      continue;
    }
    const emails = Array.isArray(metadata.emails) ? metadata.emails : [];
    const usable = emails.filter((email) => email.ownership === 'usable');
    const partner = emails.filter((email) => email.ownership === 'partner');
    if (usable.length > 0) companiesWithUsableEmail += 1;
    usablePairs += usable.length;
    partnerPairs += partner.length;
    const diagnostics = metadata.diagnostics ?? {};
    httpFetches += Number(diagnostics.fetches ?? 0);
    exaQueries += Number(diagnostics.searches ?? 0);
    const exa = diagnostics.exa;
    if (exa !== null && typeof exa === 'object') {
      exaResults += Number(exa.resultCount ?? 0);
      exaPages += Array.isArray(exa.pages) ? exa.pages.length : 0;
    }
    if (diagnostics.homepage?.url) homepageAttempts += 1;
    contactPages += Array.isArray(diagnostics.contactPages)
      ? diagnostics.contactPages.length
      : 0;
  }

  const researchAfter = await prisma.research.findUnique({
    where: { id: RESEARCH_ID },
    select: { result: true, updatedAt: true },
  });
  const researchFingerprintAfter = fingerprint(researchAfter?.result ?? null);

  const summary = {
    phase: 'complete',
    runId: run.id,
    status: completed.status,
    publishedAt: completed.publishedAt,
    qualificationVersion: completed.qualificationVersion,
    companyCount: completed.companyCount,
    processedCount: completed.processedCount,
    resultCount: results.length,
    retainedCompanies: results.filter((result) => result.decision === 'ACCEPTED').length,
    excludedCompanies: results.filter((result) => result.decision === 'EXCLUDED').length,
    companiesWithUsableEmail,
    usableUniqueCompanyEmailPairs: usablePairs,
    partnerDistributorEmailPairs: partnerPairs,
    missingEmailExclusions: results.filter(
      (result) => result.primaryExclusionReason === 'EMAIL_NOT_FOUND',
    ).length,
    foreignTelephoneExclusions: results.filter(
      (result) => result.primaryExclusionReason === 'COUNTRY_MISMATCH',
    ).length,
    technicalFailures,
    homepageAttempts,
    contactPagesFetched: contactPages,
    exaQueries,
    exaResults,
    exaPages,
    totalFetches: httpFetches,
    durationMs:
      completed.startedAt === null || completed.completedAt === null
        ? null
        : new Date(completed.completedAt).getTime() -
          new Date(completed.startedAt).getTime(),
    researchFingerprintBefore,
    researchFingerprintAfter,
    researchUnchanged: researchFingerprintBefore === researchFingerprintAfter,
  };
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
} finally {
  await prisma.$disconnect();
}
