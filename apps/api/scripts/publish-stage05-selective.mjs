import dotenv from 'dotenv';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaService } from '../dist/modules/prisma/prisma.service.js';
import { DEFAULT_LEAD_QUALIFICATION_LIMITS } from '../dist/modules/lead-qualification/lead-qualification.constants.js';
import { parseResearchSource } from '../dist/modules/lead-qualification/lead-qualification.input.js';
import { isSourceOperatorMailbox } from '../dist/modules/contact-discovery-pipeline/contact-discovery-pipeline.js';

dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env'),
});

const RESEARCH_ID = 'cmww8smxb0000z4swhooukamv';
const SOURCE_RUN_ID = 'cmwyvnwy000006osw2ydl32zx';
const outcomePath = process.argv[2];
const dryRun = process.argv.includes('--dry-run');
if (!outcomePath) throw new Error('Pass the saved reprocess result.json path.');

function compactContactDiscovery(result) {
  return {
    domain: result.domain,
    companyName: result.companyName,
    targetCountry: result.targetCountry,
    targetCountryCode: result.targetCountryCode,
    retained: result.retained,
    exclusionReason: result.exclusionReason,
    emails: result.emails.map((email) => ({
      value: email.value,
      ownership: email.ownership,
      employeeName: email.employeeName,
      employeePosition: email.employeePosition,
      employeeAssociation: email.employeeAssociation,
      sources: email.sources.map((source) => ({
        origin: source.origin,
        method: source.method,
        sourceUrl: source.sourceUrl,
      })),
    })),
    phones: result.phones.map((phone) => ({
      normalized: phone.normalized,
      originalValues: phone.originalValues,
      countries: phone.countries,
      local: phone.local,
      reliableForeign: phone.reliableForeign,
      ambiguous: phone.ambiguous,
      sourceUrls: [
        ...new Set(
          phone.sources
            .map((source) => source.sourceUrl)
            .filter((url) => url !== null),
        ),
      ],
    })),
    addresses: result.addresses.map((address) => ({
      value: address.value,
      structured: address.structured,
      sourceUrls: [
        ...new Set(
          address.sources
            .map((source) => source.sourceUrl)
            .filter((url) => url !== null),
        ),
      ],
    })),
    registrationIdentifiers: result.registrationIdentifiers.map(
      (registration) => ({
        value: registration.value,
        kind: registration.kind,
      }),
    ),
    removedContacts: result.removedContacts,
    targetAddressEvidence: result.targetAddressEvidence,
    targetTelephoneEvidence: result.targetTelephoneEvidence,
    foreignTelephoneEvidence: result.foreignTelephoneEvidence,
    diagnostics: result.diagnostics,
  };
}

function resultDecision(result) {
  if (result.retained) return 'ACCEPTED';
  return 'EXCLUDED';
}

function reason(result) {
  if (result.retained) return null;
  return result.exclusionReason === 'MISSING_USABLE_COMPANY_EMAIL'
    ? 'EMAIL_NOT_FOUND'
    : 'COUNTRY_MISMATCH';
}

function contactsFor(result) {
  return {
    emails: result.usableEmails.map((email) => ({
      value: email.value,
      role: null,
      sourceUrl: email.sources[0]?.sourceUrl ?? null,
      discoveredBy: 'contact-page',
    })),
    phones: result.phones.map((phone) => ({
      value: phone.originalValues[0] ?? phone.normalized,
      normalised: phone.normalized,
      role: null,
      sourceUrl: phone.sources[0]?.sourceUrl ?? null,
      discoveredBy: 'contact-page',
    })),
  };
}

function evidenceFor(result, observedAt) {
  const sourceValue = (source) =>
    source.origin === 'stage04'
      ? 'stage04'
      : source.origin === 'exa'
        ? 'search'
        : 'http';
  const refs = [];
  const add = (source, kind) => {
    const quote =
      typeof source.evidence === 'object' && source.evidence !== null
        ? (source.evidence.quote ?? null)
        : null;
    refs.push({
      url: source.sourceUrl ?? '',
      kind,
      quote: typeof quote === 'string' ? quote : null,
      source: sourceValue(source),
      observedAt,
    });
  };
  for (const email of [...result.usableEmails, ...result.partnerEmails, ...result.uncertainEmails]) {
    for (const source of email.sources) add(source, 'email');
  }
  for (const phone of result.phones) for (const source of phone.sources) add(source, 'phone');
  for (const address of result.addresses) for (const source of address.sources) add(source, 'address');
  for (const registration of result.registrationIdentifiers)
    for (const source of registration.sources) add(source, 'legal');
  return refs;
}

function checksFor(result) {
  const primary = reason(result);
  const addresses = contactsFor(result).emails;
  return {
    website: {
      status: 'NOT_EVALUATED',
      reason: null,
      evidence: [],
      detail: 'Contact discovery does not assess commercial website qualification.',
      technicalFailure: false,
      finalUrl: result.diagnostics.homepage.url,
      https: false,
      certificateValid: false,
      httpStatus: result.diagnostics.homepage.status,
      redirects: 0,
      temporary: false,
      failureKind: null,
      bodyText: '',
    },
    activity: {
      status: 'NOT_EVALUATED',
      reason: null,
      evidence: [],
      detail: 'Commercial activity is outside this stage.',
      technicalFailure: false,
    },
    geography: {
      status: 'NOT_EVALUATED',
      reason: null,
      evidence: [],
      detail: 'Only the minimal telephone-country rule is applied.',
      technicalFailure: false,
      addressCountry: null,
      phoneCountries: result.phones.flatMap((phone) => phone.countries),
      localPresence: result.targetTelephoneEvidence,
      foreignPresence: result.foreignTelephoneEvidence,
      conflict: false,
      discoveryAttempted: true,
    },
    relevance: {
      status: 'NOT_EVALUATED',
      reason: null,
      evidence: [],
      detail: 'Commercial relevance is outside this stage.',
      technicalFailure: false,
      matchedOfferIds: [],
      aOffers: 0,
      bOffers: 0,
      targetMarketOffers: 0,
    },
    email: {
      status: result.usableEmails.length > 0 ? 'PASS' : 'FAIL',
      reason: result.usableEmails.length > 0 ? null : 'EMAIL_NOT_FOUND',
      evidence: [],
      detail:
        result.usableEmails.length > 0
          ? 'Usable company email addresses discovered.'
          : 'No usable company-associated email discovered.',
      technicalFailure: false,
      addresses,
    },
    duplicate: {
      status: 'PASS',
      reason: null,
      evidence: [],
      detail: 'No duplicate identity detected in the run.',
      technicalFailure: false,
      canonicalCompanyKey: null,
      matchedOn: [],
    },
  };
}

function metadataFor(result, outcome, sourceRunId, observedAt) {
  return {
    algorithmVersion: 'contact-discovery-v1',
    policyVersion: 'contact-discovery-v1',
    promptVersion: null,
    semanticModel: null,
    startedAt: observedAt,
    completedAt: observedAt,
    durationMs: outcome.durationMs ?? 0,
    fetches: result.diagnostics.fetches,
    searches: result.diagnostics.searches,
    llmCalls: 0,
    promptTokens: null,
    completionTokens: null,
    retries: 0,
    limited: false,
    technicalFailure: false,
    error: null,
    publication: {
      mode: 'selective-reprocess',
      sourceRunId,
      sourceCompanyIndex: outcome.sourceIndex,
      reprocessed: true,
    },
    contactDiscovery: compactContactDiscovery(result),
  };
}

function correctedResult(company, result) {
  const emails = result.emails.map((email) => {
    if (email.sources.length === 0) return email;
    const nonOperator = email.sources.filter(
      (source) => !isSourceOperatorMailbox(email.value, source, company),
    );
    return nonOperator.length === 0
      ? { ...email, ownership: 'uncertain' }
      : email;
  });
  const usableEmails = emails.filter((email) => email.ownership === 'usable');
  const partnerEmails = emails.filter((email) => email.ownership === 'partner');
  const uncertainEmails = emails.filter(
    (email) => email.ownership === 'uncertain',
  );
  const retained =
    usableEmails.length > 0 && !result.foreignTelephoneEvidence;
  return {
    ...result,
    emails,
    usableEmails,
    partnerEmails,
    uncertainEmails,
    retained,
    exclusionReason: retained
      ? null
      : usableEmails.length === 0
        ? 'MISSING_USABLE_COMPANY_EMAIL'
        : 'FOREIGN_TELEPHONE_NO_TARGET_ESTABLISHMENT',
  };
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
  const sourceRun = await prisma.leadQualificationRun.findUnique({
    where: { id: SOURCE_RUN_ID },
  });
  if (sourceRun === null || sourceRun.publishedAt === null) {
    throw new Error('Source run is not published.');
  }
  const sourceResults = await prisma.leadQualificationResult.findMany({
    where: { runId: SOURCE_RUN_ID },
    orderBy: { sourceCompanyIndex: 'asc' },
  });
  const sourceAccepted = sourceResults.filter((row) => row.decision === 'ACCEPTED');
  const sourceExcluded = sourceResults.filter((row) => row.decision === 'EXCLUDED');
  if (sourceResults.length !== 77 || sourceAccepted.length !== 68 || sourceExcluded.length !== 9) {
    throw new Error('Unexpected source result counts.');
  }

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
  const companyByDomain = new Map(study.companies.map((company) => [company.domain, company]));
  const saved = JSON.parse(readFileSync(resolve(outcomePath), 'utf8'));
  if (!Array.isArray(saved.outcomes) || saved.outcomes.length !== 9) {
    throw new Error('Expected nine saved reprocess outcomes.');
  }

  const corrected = saved.outcomes.map((outcome) => {
    const company = companyByDomain.get(outcome.domain);
    const previous = sourceExcluded.find((row) => row.domain === outcome.domain);
    if (company === undefined || previous === undefined || outcome.new === null) {
      throw new Error(`Missing company/source result for ${outcome.domain}.`);
    }
    return { outcome, previous, company, result: correctedResult(company, outcome.new) };
  });

  const observedAt = new Date().toISOString();
  const newRows = corrected.map(({ outcome, previous, result }) => {
    const primary = reason(result);
    return {
      sourceCompanyIndex: previous.sourceCompanyIndex,
      sourceCompanyKey: previous.sourceCompanyKey,
      domain: previous.domain,
      companyName: previous.companyName,
      legalName: previous.legalName,
      country: previous.country,
      profileHash: previous.profileHash,
      decision: resultDecision(result),
      primaryExclusionReason: primary,
      exclusionReasons: primary === null ? [] : [primary],
      technicalFailure: false,
      checks: checksFor(result),
      contacts: contactsFor(result),
      evidenceSources: evidenceFor(result, observedAt),
      metadata: metadataFor(result, outcome, SOURCE_RUN_ID, observedAt),
    };
  });

  const accepted = [
    ...sourceAccepted.map((row) => ({ domain: row.domain, new: false })),
    ...corrected.filter((item) => item.result.retained).map((item) => ({ domain: item.outcome.domain, new: true })),
  ];
  const excluded = [
    ...sourceExcluded.filter(
      (row) => !corrected.some((item) => item.outcome.domain === row.domain),
    ),
    ...corrected.filter((item) => !item.result.retained).map((item) => ({ domain: item.outcome.domain, new: true })),
  ];
  const allFinal = [
    ...sourceAccepted.map((row) => ({ row, result: null })),
    ...corrected.map((item) => ({ row: item.previous, result: item.result })),
  ];
  const finalCounts = {
    retained: accepted.length,
    excluded: excluded.length,
    missing: allFinal.filter(
      (item) =>
        item.result === null
          ? false
          : item.result.exclusionReason === 'MISSING_USABLE_COMPANY_EMAIL',
    ).length + sourceExcluded.filter((row) => !corrected.some((item) => item.outcome.domain === row.domain) && row.primaryExclusionReason === 'EMAIL_NOT_FOUND').length,
    foreign: allFinal.filter(
      (item) =>
        item.result === null
          ? false
          : item.result.exclusionReason === 'FOREIGN_TELEPHONE_NO_TARGET_ESTABLISHMENT',
    ).length + sourceExcluded.filter((row) => !corrected.some((item) => item.outcome.domain === row.domain) && row.primaryExclusionReason === 'COUNTRY_MISMATCH').length,
    retainedUsable: sourceAccepted.reduce(
      (sum, row) =>
        sum +
        (row.metadata?.contactDiscovery?.emails ?? []).filter(
          (email) => email.ownership === 'usable',
        ).length,
      0,
    ) + corrected.filter((item) => item.result.retained).reduce(
      (sum, item) => sum + item.result.usableEmails.length,
      0,
    ),
    allUsable: sourceAccepted.reduce(
      (sum, row) =>
        sum +
        (row.metadata?.contactDiscovery?.emails ?? []).filter(
          (email) => email.ownership === 'usable',
        ).length,
      0,
    ) + corrected.reduce((sum, item) => sum + item.result.usableEmails.length, 0),
    partner: sourceAccepted.reduce(
      (sum, row) =>
        sum +
        (row.metadata?.contactDiscovery?.emails ?? []).filter(
          (email) => email.ownership === 'partner',
        ).length,
      0,
    ) + corrected.reduce((sum, item) => sum + item.result.partnerEmails.length, 0),
    technicalFailures: 0,
  };
  const inheritedUsage = {
    sourceRunId: SOURCE_RUN_ID,
    resultCount: sourceAccepted.length,
    fetches: sourceAccepted.reduce(
      (sum, row) => sum + Number(row.metadata?.contactDiscovery?.diagnostics?.fetches ?? 0),
      0,
    ),
    searches: sourceAccepted.reduce(
      (sum, row) => sum + Number(row.metadata?.contactDiscovery?.diagnostics?.searches ?? 0),
      0,
    ),
  };
  const reprocessedUsage = {
    resultCount: corrected.length,
    fetches: corrected.reduce((sum, item) => sum + item.result.diagnostics.fetches, 0),
    searches: corrected.reduce((sum, item) => sum + item.result.diagnostics.searches, 0),
  };
  const usage = {
    fetches: inheritedUsage.fetches + reprocessedUsage.fetches,
    searches: inheritedUsage.searches + reprocessedUsage.searches,
    llmCalls: 0,
    promptTokens: 0,
    completionTokens: 0,
    retries: 0,
    inherited: inheritedUsage,
    reprocessed: reprocessedUsage,
    reusedResultDomains: sourceAccepted.map((row) => row.domain),
    reprocessedResultDomains: corrected.map((item) => item.outcome.domain),
  };

  const summary = {
    dryRun,
    sourceRunId: SOURCE_RUN_ID,
    counts: finalCounts,
    accepted: accepted.map((item) => item.domain),
    excluded: excluded.map((item) => item.domain),
    usage,
    newRows: newRows.map((row) => ({
      domain: row.domain,
      decision: row.decision,
      reason: row.primaryExclusionReason,
      contacts: row.contacts,
      fetches: row.metadata.fetches,
      searches: row.metadata.searches,
    })),
  };
  if (dryRun) {
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } else {
    const published = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM researches WHERE id = ${RESEARCH_ID} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM lead_qualification_runs WHERE id = ${SOURCE_RUN_ID} FOR UPDATE`;
      const current = await tx.leadQualificationRun.findUnique({
        where: { id: SOURCE_RUN_ID },
      });
      if (
        current === null ||
        current.publishedAt === null ||
        current.supersededAt !== null
      ) {
        throw new Error('Source publication changed before replacement.');
      }
      const currentPublished = await tx.leadQualificationRun.findFirst({
        where: { researchId: RESEARCH_ID, publishedAt: { not: null } },
        orderBy: { publishedAt: 'desc' },
      });
      if (currentPublished?.id !== SOURCE_RUN_ID) {
        throw new Error('Source run is no longer the current publication.');
      }
      const active = await tx.leadQualificationRun.findFirst({
        where: { researchId: RESEARCH_ID, status: { in: ['QUEUED', 'RUNNING'] } },
      });
      if (active !== null) throw new Error('A Stage 05 run is active.');

      const now = new Date();
      const run = await tx.leadQualificationRun.create({
        data: {
          researchId: RESEARCH_ID,
          status: 'RUNNING',
          trigger: 'MANUAL',
          targetCountry: current.targetCountry,
          qualificationVersion: current.qualificationVersion,
          policyVersion: current.policyVersion,
          promptVersion: current.promptVersion,
          inputFingerprint: current.inputFingerprint,
          sourceResultSchemaVersion: current.sourceResultSchemaVersion,
          companyCount: 77,
          startKey: `selective-reprocess:${SOURCE_RUN_ID}:${now.toISOString()}`,
        },
      });

      const copied = sourceAccepted.map((row) => ({
        runId: run.id,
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
      }));
      await tx.leadQualificationResult.createMany({
        data: [...copied, ...newRows.map((row) => ({ ...row, runId: run.id }))],
      });
      const count = await tx.leadQualificationResult.count({ where: { runId: run.id } });
      if (count !== 77) throw new Error(`Expected 77 results, inserted ${count}.`);

      await tx.leadQualificationRun.update({
        where: { id: SOURCE_RUN_ID },
        data: { publishedAt: null, supersededAt: now },
      });
      await tx.leadQualificationRun.update({
        where: { id: run.id },
        data: {
          status: 'COMPLETED',
          processedCount: 77,
          acceptedCount: finalCounts.retained,
          excludedCount: finalCounts.excluded,
          technicalFailureCount: 0,
          usage,
          startedAt: now,
          completedAt: now,
          publishedAt: now,
          executionToken: null,
          executionLeaseUntil: null,
          error: null,
        },
      });
      return { id: run.id, counts: finalCounts, usage };
    });
    process.stdout.write(`${JSON.stringify({ ...summary, published }, null, 2)}\n`);
  }
} finally {
  await prisma.$disconnect();
}
