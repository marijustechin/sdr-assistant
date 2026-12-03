import dotenv from 'dotenv';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaService } from '../dist/modules/prisma/prisma.service.js';
import { DEFAULT_LEAD_QUALIFICATION_LIMITS } from '../dist/modules/lead-qualification/lead-qualification.constants.js';
import {
  ContactDiscoveryService,
  ExaSearchProvider,
  SafePageFetcher,
} from '../dist/modules/lead-qualification/lead-qualification.discovery.js';
import {
  LeadQualificationEngine,
  RunBudget,
} from '../dist/modules/lead-qualification/lead-qualification.engine.js';
import { SafeHttpClient } from '../dist/modules/lead-qualification/lead-qualification.http.js';
import { parseResearchSource } from '../dist/modules/lead-qualification/lead-qualification.input.js';
import { llmChat } from '../dist/modules/research/lib/llm-chat.js';
import { LlmSemanticAssessor } from '../dist/modules/lead-qualification/lead-qualification.semantic.js';
import { WebsiteValidator } from '../dist/modules/lead-qualification/lead-qualification.website.js';

dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env'),
});

const RESEARCH_ID = 'cmww8smxb0000z4swhooukamv';
const PROFILE_DOMAINS = ['dailylentes.eu', 'brolistimber.eu', 'decormania.eu'];
const OUT = 'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-pilot-3.json';

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const researchId = argument('--research', RESEARCH_ID);
const outputPath = argument('--out', OUT);
const domains = argument('--domains', PROFILE_DOMAINS.join(','))
  .split(',')
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);

const prisma = new PrismaService();
const limits = { ...DEFAULT_LEAD_QUALIFICATION_LIMITS };
const startedAt = new Date();
const budget = new RunBudget(limits);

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

  const rawCompanies = result.companies;
  const selected = domains.map((domain) => {
    const match = rawCompanies.find(
      (company) =>
        typeof company === 'object' &&
        company !== null &&
        company.domain === domain,
    );
    if (match === undefined) throw new Error(`Profile not found: ${domain}`);
    return match;
  });

  const study = parseResearchSource(
    {
      id: research.id,
      status: research.status,
      country: research.country,
      result: {
        schemaVersion: 1,
        completedThrough: '04-company-profiling',
        companies: selected,
      },
      productName: research.product.name,
      productDescription: research.product.description,
    },
    limits.maxSourceBytes,
  );

  if (study.companies.length !== domains.length) {
    throw new Error(
      `Expected ${domains.length} usable profiles, got ${study.companies.length}.`,
    );
  }

  const http = new SafeHttpClient({
    timeoutMs: limits.websiteTimeoutMs,
    maxRedirects: limits.websiteMaxRedirects,
    maxBodyBytes: limits.websiteMaxBodyBytes,
  });
  const website = new WebsiteValidator(http, limits);
  const fetcher = new SafePageFetcher(http);
  const discovery = new ContactDiscoveryService(
    fetcher,
    new ExaSearchProvider(),
    null,
    limits,
  );
  const semantic = new LlmSemanticAssessor(llmChat, limits.llmInputChars);
  const engine = new LeadQualificationEngine(
    website,
    discovery,
    semantic,
    limits,
  );

  const results = [];
  for (const company of study.companies) {
    try {
      const draft = await engine.qualify(
        company,
        { study, limits, startedAt },
        budget,
      );
      results.push({
        domain: company.domain,
        sourceIndex: company.sourceIndex,
        decision: draft.decision,
        primaryExclusionReason: draft.primaryExclusionReason,
        exclusionReasons: draft.exclusionReasons,
        checks: draft.checks,
        contacts: draft.contacts,
        evidenceSources: draft.evidenceSources,
        metadata: draft.metadata,
      });
    } catch (error) {
      results.push({
        domain: company.domain,
        sourceIndex: company.sourceIndex,
        technicalFailure: true,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const artifact = {
    pilot: 'SDR-007A-three-company-diagnostic',
    published: false,
    researchId: research.id,
    sourceResearchCompanyCount: rawCompanies.length,
    selectedDomains: domains,
    productName: research.product.name,
    productDescription: research.product.description,
    targetCountry: study.targetCountry,
    targetCountryCode: study.targetCountryCode,
    startedAt: startedAt.toISOString(),
    completedAt: new Date().toISOString(),
    providerConfig: {
      website: {
        timeoutMs: limits.websiteTimeoutMs,
        attemptsPerEndpoint: limits.websiteAttempts,
        maxRedirects: limits.websiteMaxRedirects,
        maxBodyBytes: limits.websiteMaxBodyBytes,
      },
      search: {
        provider: 'exa',
        queriesPerCompany: limits.discoverySearchQueries,
        resultsPerQuery: limits.discoverySearchResults,
        fetchedResultsPerCompany: limits.discoveryFetchedSearchResults,
        country: study.targetCountryCode,
      },
      semantic: {
        provider: 'deepseek',
        endpoint: 'https://api.deepseek.com/chat/completions',
        model: 'deepseek-flash',
        maxInputChars: limits.llmInputChars,
        maxOutputTokens: limits.llmOutputTokens,
        temperature: 0,
        thinking: 'disabled',
        callsPerCompany: limits.llmCallsPerCompany,
      },
      firecrawl: { enabled: false },
      discoveryPagesPerCompany: limits.discoveryPages,
      maxRunDurationMs: limits.runDurationMs,
    },
    usage: budget.usage,
    results,
  };

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
  process.stdout.write(`${JSON.stringify({
    status: 'complete',
    output: outputPath,
    companies: results.map((result) => ({
      domain: result.domain,
      decision: result.decision,
      technicalFailure: result.technicalFailure === true,
      reason: result.primaryExclusionReason ?? null,
    })),
    usage: budget.usage,
  }, null, 2)}\n`);
} finally {
  await prisma.$disconnect();
}
