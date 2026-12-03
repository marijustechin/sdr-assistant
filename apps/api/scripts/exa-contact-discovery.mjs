import dotenv from 'dotenv';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_LEAD_QUALIFICATION_LIMITS } from '../dist/modules/lead-qualification/lead-qualification.constants.js';
import { SafeHttpClient } from '../dist/modules/lead-qualification/lead-qualification.http.js';
import { extractContactCandidates } from '../dist/modules/contact-discovery/contact-discovery.extractor.js';
import { searchExa } from '../dist/modules/research/lib/exa-search.js';

dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env'),
});

const PREVIOUS_RESULT =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.2-contact-pages\\2026-11-27T08-13-13-568Z\\result.json';
const OUTPUT_ROOT =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.3-exa';
const MAX_QUERIES = 50;
const RESULTS_PER_QUERY = 5;
const MAX_PAGES_PER_COMPANY = 3;
const MAX_PAGE_FETCHES = 150;
const COMPANY_CONCURRENCY = DEFAULT_LEAD_QUALIFICATION_LIMITS.websiteConcurrency;

const SEARCH_TERMS = [
  'kontaktai',
  'susisiekite',
  'pardavimai',
  'eksportas',
  'didmeninė prekyba',
  'vadovybė',
];

const LINK_TERMS =
  /\b(?:contact|contacts|kontakt(?:ai|i|y|us)?|susisiek(?:ite|imas)?|about|company|apie|legal|imprint|team|people|employee|management|sales|pardavim|export|eksport|wholesale|didmen|b2b|business|purchase|support|service|branch|office|representative)\b/i;

function decodeEntities(value) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)));
}

function maskHidden(html) {
  const mask = (value) => ' '.repeat(value.length);
  return html
    .replace(/<!--[\s\S]*?-->/g, mask)
    .replace(/<script\b[\s\S]*?<\/script>/gi, mask)
    .replace(/<style\b[\s\S]*?<\/style>/gi, mask)
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, mask);
}

function visibleText(html) {
  return decodeEntities(maskHidden(html).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeEmail(value) {
  return value.trim().toLowerCase();
}

function normalizeUrl(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

function isInternal(host, companyDomain) {
  const clean = host.toLowerCase().replace(/^www\./, '');
  const base = companyDomain.toLowerCase().replace(/^www\./, '');
  return clean === base || clean.endsWith(`.${base}`);
}

function isAsset(value) {
  return /\.(?:jpg|jpeg|png|gif|webp|svg|ico|css|js|pdf|zip|docx?|xlsx?|pptx?|mp4|mp3|woff2?|ttf)$/i.test(
    value,
  );
}

function stringField(value) {
  return typeof value === 'string' ? value : '';
}

function companyAliases(company) {
  const aliases = new Set();
  if (company.companyName) aliases.add(company.companyName.toLowerCase());
  aliases.add(company.domain.toLowerCase());
  const first = company.domain.split('.')[0];
  if (first.length >= 4) aliases.add(first);
  return [...aliases];
}

function previouslyFetched(company) {
  const urls = new Set();
  const add = (value) => {
    if (typeof value === 'string') {
      const normalized = normalizeUrl(value);
      if (normalized !== null) urls.add(normalized);
    }
  };
  add(company.homepage?.fetchedUrl);
  for (const page of company.contactPages ?? []) {
    add(page.url);
    add(page.fetchedUrl);
  }
  return urls;
}

function selectPages(company, results, fetchedBefore) {
  const selected = [];
  for (const result of results) {
    const normalized = normalizeUrl(stringField(result.url));
    if (normalized === null) continue;
    if (fetchedBefore.has(normalized)) continue;
    if (isAsset(normalized)) continue;
    const url = new URL(normalized);
    if (url.pathname === '/' || url.pathname === '') continue;
    if (url.hostname.toLowerCase().replace(/^www\./, '') === company.domain.toLowerCase().replace(/^www\./, '') && url.pathname === '/') {
      continue;
    }

    const internal = isInternal(url.hostname, company.domain);
    const resultText = [
      stringField(result.title),
      stringField(result.snippet),
      stringField(result.summary),
      normalized,
    ].join(' ');
    const aliases = companyAliases(company);
    const companyMatch = aliases.some((alias) =>
      resultText.toLowerCase().includes(alias),
    );
    if (!internal && !companyMatch) continue;
    if (!internal && !LINK_TERMS.test(resultText)) {
      // External pages must show a contact/company signal, not merely a name.
      continue;
    }

    let score = internal ? 100 : 20;
    if (LINK_TERMS.test(resultText)) score += 30;
    if (/contact|kontakt|susisiek/i.test(resultText)) score += 20;
    if (/sales|pardavim|export|eksport|wholesale|didmen|b2b/i.test(resultText)) score += 10;
    selected.push({
      url: normalized,
      title: stringField(result.title),
      snippet: stringField(result.snippet),
      summary: stringField(result.summary),
      internal,
      score,
    });
  }
  return selected
    .sort((left, right) => right.score - left.score || left.url.localeCompare(right.url))
    .slice(0, MAX_PAGES_PER_COMPANY);
}

function isCandidateAssociated(html, company, candidate) {
  if (candidate.method === 'json_ld') {
    // JSON-LD from an external page must still carry the researched company name.
    const text = visibleText(html).toLowerCase();
    return companyAliases(company).some((alias) => text.includes(alias));
  }
  const text = visibleText(html).toLowerCase();
  const aliases = companyAliases(company);
  const value =
    candidate.kind === 'phone'
      ? (candidate.normalized ?? candidate.value).replace(/\D/g, '')
      : candidate.value.toLowerCase();
  if (value.length < 4) return false;
  for (const alias of aliases) {
    let index = text.indexOf(alias);
    while (index >= 0) {
      const window = text.slice(Math.max(0, index - 300), index + alias.length + 300);
      const haystack =
        candidate.kind === 'phone' ? window.replace(/\D/g, '') : window;
      if (haystack.includes(value)) return true;
      index = text.indexOf(alias, index + alias.length);
    }
  }
  return false;
}

function emptyGroups() {
  return {
    emails: [],
    phones: [],
    postal_addresses: [],
    registration_identifiers: [],
  };
}

function addCandidates(target, candidates) {
  for (const candidate of candidates) {
    if (candidate.kind === 'email') target.emails.push(candidate);
    if (candidate.kind === 'phone') target.phones.push(candidate);
    if (candidate.kind === 'postal_address') target.postal_addresses.push(candidate);
    if (candidate.kind === 'registration_identifier') {
      target.registration_identifiers.push(candidate);
    }
  }
}

async function mapConcurrent(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

function safeFilePart(value) {
  return value.toLowerCase().replace(/[^a-z0-9.-]+/g, '_');
}

function originalEmails(company) {
  return new Set(
    (company.homepage?.original?.emails ?? []).map((email) =>
      normalizeEmail(email.value),
    ),
  );
}

const args = {
  previous: process.argv.includes('--previous')
    ? process.argv[process.argv.indexOf('--previous') + 1]
    : PREVIOUS_RESULT,
  dryRun: process.argv.includes('--dry-run'),
};
const startedAt = new Date();
const stamp = startedAt.toISOString().replace(/[:.]/g, '-');
const outputDir = join(OUTPUT_ROOT, stamp);
const htmlDir = join(outputDir, 'html');
const resultPath = join(outputDir, 'result.json');

const previous = JSON.parse(await readFile(args.previous, 'utf8'));
if (!Array.isArray(previous.companies) || previous.companies.length !== 77) {
  throw new Error('Previous contact-page result must contain 77 companies.');
}

const targets = previous.companies
  .filter((company) => company.uniqueEmails.length <= 1)
  .sort((left, right) => left.uniqueEmails.length - right.uniqueEmails.length);
if (targets.length !== 50) {
  throw new Error(`Expected 50 zero/one-email companies, got ${targets.length}.`);
}

const limits = { ...DEFAULT_LEAD_QUALIFICATION_LIMITS };
const client = new SafeHttpClient({
  timeoutMs: limits.websiteTimeoutMs,
  maxRedirects: limits.websiteMaxRedirects,
  maxBodyBytes: limits.websiteMaxBodyBytes,
});

if (!args.dryRun) await mkdir(htmlDir, { recursive: true });

let queryCount = 0;
let searchResultCount = 0;
let pageFetchAttempts = 0;

const companies = await mapConcurrent(
  targets,
  COMPANY_CONCURRENCY,
  async (company) => {
    const companyStartedAt = Date.now();
    const query = `${company.companyName ?? company.domain} ${company.domain} ${SEARCH_TERMS.join(' ')}`;
    const record = {
      domain: company.domain,
      companyName: company.companyName,
      priorEmailCount: company.uniqueEmails.length,
      priorEmails: company.uniqueEmails,
      query,
      search: {
        searchedAt: null,
        results: [],
        error: null,
      },
      selectedPages: [],
      fetchedPages: [],
      acceptedCandidates: emptyGroups(),
      rejectedCandidates: [],
      newEmails: [],
      durationMs: 0,
    };

    let search;
    if (args.dryRun) {
      record.durationMs = Date.now() - companyStartedAt;
      return record;
    }
    try {
      queryCount += 1;
      search = await searchExa(query, RESULTS_PER_QUERY, 'Lithuania');
      record.search.searchedAt = search.searchedAt;
      record.search.results = search.results;
      searchResultCount += search.results.length;
    } catch (error) {
      record.search.error = error instanceof Error ? error.message : String(error);
      record.durationMs = Date.now() - companyStartedAt;
      return record;
    }

    const fetchedBefore = previouslyFetched(company);
    const selected = selectPages(company, search.results, fetchedBefore);
    record.selectedPages = selected;

    if (!args.dryRun) {
      for (const [index, page] of selected.entries()) {
        if (pageFetchAttempts >= MAX_PAGE_FETCHES) break;
        pageFetchAttempts += 1;
        const pageRecord = {
          url: page.url,
          internal: page.internal,
          fetchedUrl: null,
          httpStatus: null,
          rawHtmlArtifact: null,
          redirects: 0,
          error: null,
          acceptedCandidates: emptyGroups(),
          rejectedCandidates: [],
        };
        try {
          const response = await client.request(page.url);
          pageRecord.fetchedUrl = response.url;
          pageRecord.httpStatus = response.status;
          pageRecord.redirects = response.redirects;
          if (response.body.length > 0) {
            const fileName = `${safeFilePart(company.domain)}-${index + 1}.html`;
            await writeFile(join(htmlDir, fileName), response.body, 'utf8');
            pageRecord.rawHtmlArtifact = `html/${fileName}`;
          }
          if (response.status >= 200 && response.status < 300) {
            try {
              const extraction = extractContactCandidates({
                html: response.body,
                sourceUrl: response.url,
              });
              for (const candidate of extraction.candidates) {
                const associated =
                  page.internal || isCandidateAssociated(response.body, company, candidate);
                if (associated) {
                  addCandidates(pageRecord.acceptedCandidates, [candidate]);
                  addCandidates(record.acceptedCandidates, [candidate]);
                } else {
                  pageRecord.rejectedCandidates.push({
                    candidate,
                    reason: 'external page lacks a company-associated contact window',
                  });
                }
              }
            } catch (error) {
              pageRecord.error =
                `Extraction failed: ${error instanceof Error ? error.message : String(error)}`;
            }
          } else {
            pageRecord.error = `HTTP ${response.status}`;
          }
        } catch (error) {
          pageRecord.error = error instanceof Error ? error.message : String(error);
        }
        record.fetchedPages.push(pageRecord);
      }
    }

    const existingEmails = new Set(
      company.uniqueEmails.map((email) => normalizeEmail(email.value)),
    );
    const newEmailMap = new Map();
    for (const candidate of record.acceptedCandidates.emails) {
      const value = normalizeEmail(candidate.value);
      if (!existingEmails.has(value) && !newEmailMap.has(value)) {
        newEmailMap.set(value, {
          value,
          sources: [],
        });
      }
      if (newEmailMap.has(value)) {
        newEmailMap.get(value).sources.push(candidate);
      }
    }
    record.newEmails = [...newEmailMap.values()];
    record.durationMs = Date.now() - companyStartedAt;
    return record;
  },
);

const beforeCompaniesWithEmail = previous.companies.filter(
  (company) => company.uniqueEmails.length > 0,
).length;
const afterEmailMap = new Map(
  previous.companies.map((company) => [
    company.domain,
    new Set(company.uniqueEmails.map((email) => normalizeEmail(email.value))),
  ]),
);
for (const company of companies) {
  const set = afterEmailMap.get(company.domain);
  for (const email of company.newEmails) set.add(email.value);
}
const afterPairs = [...afterEmailMap.values()].reduce(
  (sum, emails) => sum + emails.size,
  0,
);
const afterDistribution = { '0': 0, '1': 0, '2-3': 0, '4-5': 0, '6+': 0 };
for (const emails of afterEmailMap.values()) {
  const count = emails.size;
  if (count === 0) afterDistribution['0'] += 1;
  else if (count === 1) afterDistribution['1'] += 1;
  else if (count <= 3) afterDistribution['2-3'] += 1;
  else if (count <= 5) afterDistribution['4-5'] += 1;
  else afterDistribution['6+'] += 1;
}
const newEmails = companies.reduce((sum, company) => sum + company.newEmails.length, 0);
const zeroTargets = companies.filter((company) => company.priorEmailCount === 0);
const oneTargets = companies.filter((company) => company.priorEmailCount === 1);

const aggregates = {
  before: {
    companiesWithEmail: beforeCompaniesWithEmail,
    companiesWithoutEmail: previous.companies.length - beforeCompaniesWithEmail,
    uniqueCompanyEmailPairs: previous.companies.reduce(
      (sum, company) => sum + company.uniqueEmails.length,
      0,
    ),
  },
  after: {
    companiesWithEmail: [...afterEmailMap.values()].filter((emails) => emails.size > 0).length,
    companiesWithoutEmail: [...afterEmailMap.values()].filter((emails) => emails.size === 0).length,
    uniqueCompanyEmailPairs: afterPairs,
    emailCountDistribution: afterDistribution,
  },
  newlyDiscoveredEmails: newEmails,
  zeroEmailYield: {
    companies: zeroTargets.length,
    companiesWithNewEmail: zeroTargets.filter((company) => company.newEmails.length > 0).length,
    newEmails: zeroTargets.reduce((sum, company) => sum + company.newEmails.length, 0),
  },
  oneEmailYield: {
    companies: oneTargets.length,
    companiesWithNewEmail: oneTargets.filter((company) => company.newEmails.length > 0).length,
    newEmails: oneTargets.reduce((sum, company) => sum + company.newEmails.length, 0),
  },
  exa: {
    queries: queryCount,
    searchResults: searchResultCount,
    maxQueries: MAX_QUERIES,
    maxSearchResults: MAX_QUERIES * RESULTS_PER_QUERY,
  },
  pages: {
    fetchAttempts: pageFetchAttempts,
    maxFetches: MAX_PAGE_FETCHES,
    maxPerCompany: MAX_PAGES_PER_COMPANY,
  },
};

if (args.dryRun) {
  process.stdout.write(
    `${JSON.stringify({
      dryRun: true,
      targets: targets.length,
      zeroEmailTargets: targets.filter((company) => company.uniqueEmails.length === 0).length,
      oneEmailTargets: targets.filter((company) => company.uniqueEmails.length === 1).length,
      maxQueries: MAX_QUERIES,
      maxSearchResults: MAX_QUERIES * RESULTS_PER_QUERY,
      maxPageFetches: MAX_PAGE_FETCHES,
      outputDir,
      resultPath,
    }, null, 2)}\n`,
  );
  process.exitCode = 0;
} else {
  const artifact = {
    stage: '05.1.3',
    generatedAt: new Date().toISOString(),
    previousResult: args.previous,
    budget: {
      maxQueries: MAX_QUERIES,
      maxSearchResults: MAX_QUERIES * RESULTS_PER_QUERY,
      maxPageFetches: MAX_PAGE_FETCHES,
      maxPageFetchesPerCompany: MAX_PAGES_PER_COMPANY,
      llmCalls: 0,
      firecrawlCalls: 0,
    },
    limits: {
      concurrency: COMPANY_CONCURRENCY,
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
      resultPath,
      htmlDir,
      aggregates,
    }, null, 2)}\n`,
  );
}


