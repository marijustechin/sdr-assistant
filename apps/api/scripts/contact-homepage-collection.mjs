import dotenv from 'dotenv';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaService } from '../dist/modules/prisma/prisma.service.js';
import { DEFAULT_LEAD_QUALIFICATION_LIMITS } from '../dist/modules/lead-qualification/lead-qualification.constants.js';
import { SafeHttpClient } from '../dist/modules/lead-qualification/lead-qualification.http.js';
import { parseResearchSource } from '../dist/modules/lead-qualification/lead-qualification.input.js';
import { extractContactCandidates } from '../dist/modules/contact-discovery/contact-discovery.extractor.js';

dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env'),
});

const RESEARCH_ID = 'cmww8smxb0000z4swhooukamv';
const OUTPUT_ROOT =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.2-homepages';

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

const researchId = argument('--research', RESEARCH_ID);
const dryRun = process.argv.includes('--dry-run');
const limits = { ...DEFAULT_LEAD_QUALIFICATION_LIMITS };
const startedAt = new Date();
const stamp = startedAt.toISOString().replace(/[:.]/g, '-');
const outputDir = join(OUTPUT_ROOT, stamp);
const htmlDir = join(outputDir, 'html');
const resultPath = join(outputDir, 'result.json');

function safeFilePart(domain) {
  return domain.toLowerCase().replace(/[^a-z0-9.-]+/g, '_');
}

function normalizeEmail(value) {
  return value.trim().toLowerCase();
}

function normalizeAddress(value) {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function normalizePhone(value) {
  const trimmed = value.trim().replace(/^tel:/i, '');
  const plus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  if (!plus && !trimmed.startsWith('00')) return null;
  return `+${digits.replace(/^00/, '')}`;
}

async function mapConcurrent(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from(
    { length: Math.min(Math.max(1, limit), items.length) },
    async () => {
      while (true) {
        const index = next;
        next += 1;
        if (index >= items.length) return;
        results[index] = await worker(items[index], index);
      }
    },
  );
  await Promise.all(runners);
  return results;
}

function originalContacts(company) {
  return {
    emails: company.emails.map((email) => ({
      value: email.value,
      normalized: email.value.trim().toLowerCase(),
      label: email.label,
      sourceUrl: email.sourceUrl,
      method: 'stage04',
    })),
    phones: company.phones.map((phone) => ({
      value: phone.value,
      normalized:
        phone.normalised ??
        normalizePhone(phone.value),
      label: phone.label,
      sourceUrl: phone.sourceUrl,
      method: 'stage04',
    })),
    address: company.address,
    city: company.city,
    country: company.country,
    registrationIdentifiers: [company.code, company.vat].filter(
      (value) => typeof value === 'string' && value.trim().length > 0,
    ),
  };
}

async function fetchHomepage(client, domain) {
  const attempts = [];
  const httpsUrl = `https://${domain}/`;
  try {
    const response = await client.request(httpsUrl);
    return { response, transport: 'https', attempts };
  } catch (error) {
    attempts.push({
      scheme: 'https',
      error: error instanceof Error ? error.message : String(error),
    });
  }

  const httpUrl = `http://${domain}/`;
  try {
    const response = await client.request(httpUrl);
    return { response, transport: 'http', attempts };
  } catch (error) {
    attempts.push({
      scheme: 'http',
      error: error instanceof Error ? error.message : String(error),
    });
    return { response: null, transport: null, attempts };
  }
}

const prisma = new PrismaService();

try {
  const research = await prisma.research.findUnique({
    where: { id: researchId },
    include: { product: true },
  });
  if (research === null) throw new Error(`Research not found: ${researchId}`);
  if (research.status !== 'COMPLETED') {
    throw new Error(`Research is not completed: ${research.status}`);
  }

  const result = research.result;
  if (
    typeof result !== 'object' ||
    result === null ||
    !Array.isArray(result.companies)
  ) {
    throw new Error('Research result has no companies array.');
  }

  const study = parseResearchSource(
    {
      id: research.id,
      status: research.status,
      country: research.country,
      result: {
        schemaVersion: 1,
        completedThrough: '04-company-profiling',
        companies: result.companies,
      },
      productName: research.product.name,
      productDescription: research.product.description,
    },
    limits.maxSourceBytes,
  );

  if (study.companies.length !== 77) {
    throw new Error(
      `Expected 77 usable profiles, got ${study.companies.length}.`,
    );
  }

  if (dryRun) {
    process.stdout.write(
      `${JSON.stringify({
        dryRun: true,
        researchId,
        companyCount: study.companies.length,
        outputDir,
        resultPath,
        limits: {
          concurrency: limits.websiteConcurrency,
          timeoutMs: limits.websiteTimeoutMs,
          redirects: limits.websiteMaxRedirects,
          maxBodyBytes: limits.websiteMaxBodyBytes,
        },
      }, null, 2)}\n`,
    );
    process.exitCode = 0;
    await prisma.$disconnect();
    process.exit(0);
  }

  await mkdir(htmlDir, { recursive: true });
  const client = new SafeHttpClient({
    timeoutMs: limits.websiteTimeoutMs,
    maxRedirects: limits.websiteMaxRedirects,
    maxBodyBytes: limits.websiteMaxBodyBytes,
  });

  const companies = await mapConcurrent(
    study.companies,
    limits.websiteConcurrency,
    async (company) => {
      const companyStartedAt = Date.now();
      const original = originalContacts(company);
      const record = {
        domain: company.domain,
        companyName: company.name,
        original,
        fetchedUrl: null,
        httpStatus: null,
        transport: null,
        truncated: false,
        rawHtmlArtifact: null,
        fetchError: null,
        fetchAttempts: [],
        extractionError: null,
        candidates: {
          emails: [],
          phones: [],
          postal_addresses: [],
          registration_identifiers: [],
        },
        durationMs: 0,
      };

      try {
        const fetched = await fetchHomepage(client, company.domain);
        record.fetchAttempts = fetched.attempts;
        if (fetched.response === null) {
          record.fetchError = 'Homepage retrieval failed.';
          record.durationMs = Date.now() - companyStartedAt;
          return record;
        }

        const response = fetched.response;
        record.fetchedUrl = response.url;
        record.httpStatus = response.status;
        record.transport = fetched.transport;
        record.truncated = response.truncated;

        if (response.body.length > 0) {
          const fileName = `${safeFilePart(company.domain)}.html`;
          await writeFile(join(htmlDir, fileName), response.body, 'utf8');
          record.rawHtmlArtifact = `html/${fileName}`;
        }

        if (response.status < 200 || response.status >= 300) {
          record.fetchError = `Homepage returned HTTP ${response.status}.`;
          record.durationMs = Date.now() - companyStartedAt;
          return record;
        }

        try {
          const extraction = extractContactCandidates({
            html: response.body,
            sourceUrl: response.url,
          });
          for (const candidate of extraction.candidates) {
            if (candidate.kind === 'email') record.candidates.emails.push(candidate);
            if (candidate.kind === 'phone') record.candidates.phones.push(candidate);
            if (candidate.kind === 'postal_address') {
              record.candidates.postal_addresses.push(candidate);
            }
            if (candidate.kind === 'registration_identifier') {
              record.candidates.registration_identifiers.push(candidate);
            }
          }
        } catch (error) {
          record.extractionError =
            error instanceof Error ? error.message : String(error);
        }
      } catch (error) {
        record.fetchError =
          error instanceof Error ? error.message : String(error);
      }

      record.durationMs = Date.now() - companyStartedAt;
      return record;
    },
  );

  const byMethod = {};
  for (const method of ['json_ld', 'mailto', 'tel', 'visible_text']) {
    byMethod[method] = companies.reduce(
      (sum, company) =>
        sum +
        [
          ...company.candidates.emails,
          ...company.candidates.phones,
          ...company.candidates.postal_addresses,
          ...company.candidates.registration_identifiers,
        ].filter((candidate) => candidate.method === method).length,
      0,
    );
  }

  const aggregates = {
    researchId,
    totalCompanies: companies.length,
    fetchedHomepages: companies.filter(
      (company) => company.httpStatus !== null && company.httpStatus >= 200 && company.httpStatus < 300,
    ).length,
    failedHomepageRetrievals: companies.filter(
      (company) => company.fetchError !== null,
    ).length,
    companiesWithEmailBefore: companies.filter(
      (company) => company.original.emails.length > 0,
    ).length,
    companiesWithEmailAfter: companies.filter(
      (company) =>
        company.original.emails.length > 0 ||
        company.candidates.emails.length > 0,
    ).length,
    companiesWithTelephoneBefore: companies.filter(
      (company) => company.original.phones.length > 0,
    ).length,
    companiesWithTelephoneAfter: companies.filter(
      (company) =>
        company.original.phones.length > 0 ||
        company.candidates.phones.length > 0,
    ).length,
    companiesWithAddressBefore: companies.filter(
      (company) => typeof company.original.address === 'string' &&
        company.original.address.trim().length > 0,
    ).length,
    companiesWithAddressAfter: companies.filter(
      (company) =>
        (typeof company.original.address === 'string' &&
          company.original.address.trim().length > 0) ||
        company.candidates.postal_addresses.length > 0,
    ).length,
    companiesWithNewlyDiscoveredContacts: companies.filter((company) => {
      const originalEmails = new Set(
        company.original.emails.map((email) => normalizeEmail(email.value)),
      );
      const originalPhones = new Set(
        company.original.phones
          .map((phone) => phone.normalized ?? normalizePhone(phone.value))
          .filter((phone) => phone !== null),
      );
      const originalAddresses = new Set(
        [company.original.address]
          .filter((address) => typeof address === 'string')
          .map((address) => normalizeAddress(address)),
      );
      return (
        company.candidates.emails.some(
          (email) => !originalEmails.has(normalizeEmail(email.value)),
        ) ||
        company.candidates.phones.some(
          (phone) => !originalPhones.has(phone.normalized),
        ) ||
        company.candidates.postal_addresses.some(
          (address) => !originalAddresses.has(normalizeAddress(address.value)),
        )
      );
    }).length,
    candidatesByMethod: byMethod,
    totalExtractedCandidates: companies.reduce(
      (sum, company) =>
        sum +
        company.candidates.emails.length +
        company.candidates.phones.length +
        company.candidates.postal_addresses.length +
        company.candidates.registration_identifiers.length,
      0,
    ),
  };

  const artifact = {
    stage: '05.1.2',
    researchId,
    generatedAt: new Date().toISOString(),
    sourceCompanyCount: study.companies.length,
    homepageOnly: true,
    providerCalls: {
      exa: 0,
      llm: 0,
      firecrawl: 0,
    },
    limits: {
      concurrency: limits.websiteConcurrency,
      timeoutMs: limits.websiteTimeoutMs,
      maxRedirects: limits.websiteMaxRedirects,
      maxBodyBytes: limits.websiteMaxBodyBytes,
    },
    aggregates,
    companies,
  };

  await writeFile(resultPath, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
  process.stdout.write(
    `${JSON.stringify({
      status: 'complete',
      researchId,
      resultPath,
      htmlDir,
      aggregates,
    }, null, 2)}\n`,
  );
} finally {
  await prisma.$disconnect();
}
