import dotenv from 'dotenv';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaService } from '../dist/modules/prisma/prisma.service.js';
import { DEFAULT_LEAD_QUALIFICATION_LIMITS } from '../dist/modules/lead-qualification/lead-qualification.constants.js';
import { parseResearchSource } from '../dist/modules/lead-qualification/lead-qualification.input.js';
import { createLiveContactDiscoveryPipeline } from '../dist/modules/contact-discovery-pipeline/contact-discovery.live.js';

dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env'),
});

const RESEARCH_ID = 'cmww8smxb0000z4swhooukamv';
const RUN_ID = 'cmwyvnwy000006osw2ydl32zx';
const PREFLIGHT = process.argv.includes('--preflight');
const OUT_ROOT = resolve(
  'C:/Users/msmig/Projektai/_backupsForProjects/SDR-007A-05.1.6-excluded-reprocess',
);

function emailCount(result, ownership) {
  return result.emails.filter((email) => email.ownership === ownership).length;
}

function reasonFor(result) {
  if (result.retained) return null;
  return result.exclusionReason;
}

const prisma = new PrismaService();
try {
  const research = await prisma.research.findUnique({
    where: { id: RESEARCH_ID },
    select: {
      id: true,
      status: true,
      country: true,
      result: true,
      product: { select: { name: true, description: true } },
    },
  });
  if (research === null) throw new Error('Research not found.');

  const allResults = await prisma.leadQualificationResult.findMany({
    where: { runId: RUN_ID },
    orderBy: { sourceCompanyIndex: 'asc' },
  });
  const excluded = allResults.filter((result) => result.decision === 'EXCLUDED');
  if (excluded.length !== 9) {
    throw new Error(`Expected 9 excluded results, found ${excluded.length}.`);
  }
  const excludedDomains = new Set(excluded.map((result) => result.domain));

  const study = parseResearchSource(
    {
      id: research.id,
      status: research.status,
      country: research.country,
      result: research.result,
      productName: research.product?.name ?? '',
      productDescription: research.product?.description ?? '',
    },
    DEFAULT_LEAD_QUALIFICATION_LIMITS.maxSourceBytes,
  );
  const companies = study.companies.filter((company) =>
    excludedDomains.has(company.domain),
  );
  if (companies.length !== 9) {
    throw new Error(
      `Expected 9 source profiles for excluded domains, found ${companies.length}.`,
    );
  }

  const base = {
    retained: allResults.filter((result) => result.decision === 'ACCEPTED').length,
    excluded: excluded.length,
    missing: excluded.filter(
      (result) => result.primaryExclusionReason === 'EMAIL_NOT_FOUND',
    ).length,
    foreign: excluded.filter(
      (result) => result.primaryExclusionReason === 'COUNTRY_MISMATCH',
    ).length,
    retainedUsable: allResults
      .filter((result) => result.decision === 'ACCEPTED')
      .reduce(
        (sum, result) =>
          sum +
          (result.metadata?.contactDiscovery?.emails ?? []).filter(
            (email) => email.ownership === 'usable',
          ).length,
        0,
      ),
    allUsable: allResults.reduce(
      (sum, result) =>
        sum +
        (result.metadata?.contactDiscovery?.emails ?? []).filter(
          (email) => email.ownership === 'usable',
        ).length,
      0,
    ),
    partner: allResults.reduce(
      (sum, result) =>
        sum +
        (result.metadata?.contactDiscovery?.emails ?? []).filter(
          (email) => email.ownership === 'partner',
        ).length,
      0,
    ),
  };

  if (PREFLIGHT) {
    process.stdout.write(
      `${JSON.stringify(
        {
          researchId: RESEARCH_ID,
          runId: RUN_ID,
          targetCountry: study.targetCountry,
          targetCountryCode: study.targetCountryCode,
          base,
          companies: companies.map((company) => ({
            sourceIndex: company.sourceIndex,
            domain: company.domain,
            name: company.name,
            legalName: company.legalName,
            code: company.code,
            vat: company.vat,
          })),
        },
        null,
        2,
      )}\n`,
    );
    process.exitCode = 0;
  } else {
    const startedAt = new Date().toISOString();
    const outputDir = resolve(OUT_ROOT, startedAt.replace(/[:.]/g, '-'));
    mkdirSync(outputDir, { recursive: true });
    const pipeline = createLiveContactDiscoveryPipeline();
    const sourceByDomain = new Map(
      companies.map((company) => [company.domain, company]),
    );
    const previousByDomain = new Map(
      excluded.map((result) => [result.domain, result]),
    );
    const outcomes = [];

    for (const domain of [...excludedDomains].sort()) {
      const company = sourceByDomain.get(domain);
      const previous = previousByDomain.get(domain);
      if (company === undefined || previous === undefined) {
        throw new Error(`Missing source/profile for ${domain}.`);
      }
      const companyStartedAt = Date.now();
      let result = null;
      let error = null;
      try {
        result = await pipeline.collect(
          company,
          study.targetCountry,
          study.targetCountryCode ?? '',
        );
      } catch (caught) {
        error = caught instanceof Error ? caught.message : String(caught);
      }
      const outcome = {
        domain,
        companyName: company.name,
        sourceIndex: company.sourceIndex,
        previous: {
          decision: previous.decision,
          reason: previous.primaryExclusionReason,
          contacts: previous.contacts,
        },
        new: result,
        error,
        durationMs: Date.now() - companyStartedAt,
      };
      outcomes.push(outcome);
      writeFileSync(
        resolve(outputDir, 'progress.json'),
        `${JSON.stringify({ startedAt, outcomes }, null, 2)}\n`,
        'utf8',
      );
    }

    const completedAt = new Date().toISOString();
    const completed = outcomes.filter((outcome) => outcome.new !== null);
    const accepted = completed.filter((outcome) => outcome.new.retained);
    const projected = {
      retained: base.retained + accepted.length,
      excluded: base.excluded - accepted.length,
      retainedUsable:
        base.retainedUsable +
        accepted.reduce(
          (sum, outcome) => sum + emailCount(outcome.new, 'usable'),
          0,
        ),
      allUsable:
        base.allUsable +
        completed.reduce(
          (sum, outcome) => sum + emailCount(outcome.new, 'usable'),
          0,
        ),
      partner:
        base.partner +
        completed.reduce(
          (sum, outcome) => sum + emailCount(outcome.new, 'partner'),
          0,
        ),
      missing:
        base.missing -
        accepted.filter(
          (outcome) => outcome.previous.reason === 'EMAIL_NOT_FOUND',
        ).length +
        completed.filter(
          (outcome) =>
            !outcome.new.retained &&
            outcome.new.exclusionReason === 'MISSING_USABLE_COMPANY_EMAIL' &&
            outcome.previous.reason !== 'EMAIL_NOT_FOUND',
        ).length,
      foreign:
        base.foreign -
        accepted.filter(
          (outcome) => outcome.previous.reason === 'COUNTRY_MISMATCH',
        ).length +
        completed.filter(
          (outcome) =>
            !outcome.new.retained &&
            outcome.new.exclusionReason ===
              'FOREIGN_TELEPHONE_NO_TARGET_ESTABLISHMENT' &&
            outcome.previous.reason !== 'COUNTRY_MISMATCH',
        ).length,
      technicalFailures: outcomes.filter((outcome) => outcome.error !== null).length,
      exaQueries: completed.reduce(
        (sum, outcome) => sum + (outcome.new.diagnostics.exa?.queries?.length ?? 0),
        0,
      ),
      contactPageRetries: completed.reduce(
        (sum, outcome) =>
          sum +
          outcome.new.diagnostics.contactPages.filter(
            (page) => page.retried === true,
          ).length,
        0,
      ),
      totalFetches: completed.reduce(
        (sum, outcome) => sum + outcome.new.diagnostics.fetches,
        0,
      ),
    };
    if (projected.exaQueries > 18) {
      throw new Error(`Exa query cap exceeded: ${projected.exaQueries}.`);
    }

    const report = {
      runId: RUN_ID,
      researchId: RESEARCH_ID,
      targetCountry: study.targetCountry,
      targetCountryCode: study.targetCountryCode,
      startedAt,
      completedAt,
      durationMs:
        new Date(completedAt).getTime() - new Date(startedAt).getTime(),
      base,
      projected,
      outcomes,
    };
    writeFileSync(
      resolve(outputDir, 'result.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      'utf8',
    );
    process.stdout.write(
      `${JSON.stringify(
        {
          outputDir,
          startedAt,
          completedAt,
          durationMs: report.durationMs,
          base,
          projected,
          companies: outcomes.map((outcome) => ({
            domain: outcome.domain,
            error: outcome.error,
            previousReason: outcome.previous.reason,
            decision: outcome.new?.retained ? 'ACCEPTED' : 'EXCLUDED',
            reason: outcome.new ? reasonFor(outcome.new) : null,
            usable: outcome.new ? outcome.new.usableEmails.length : null,
            partner: outcome.new ? outcome.new.partnerEmails.length : null,
            exaQueries: outcome.new?.diagnostics.exa?.queries?.length ?? 0,
            durationMs: outcome.durationMs,
          })),
        },
        null,
        2,
      )}\n`,
    );
  }
} finally {
  await prisma.$disconnect();
}

