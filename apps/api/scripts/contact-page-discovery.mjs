import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_LEAD_QUALIFICATION_LIMITS } from '../dist/modules/lead-qualification/lead-qualification.constants.js';
import { SafeHttpClient } from '../dist/modules/lead-qualification/lead-qualification.http.js';
import { extractContactCandidates } from '../dist/modules/contact-discovery/contact-discovery.extractor.js';

const PREVIOUS_ROOT =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.2-homepages\\2026-11-26T21-25-02-555Z';
const PREVIOUS_RESULT = join(PREVIOUS_ROOT, 'result.json');
const OUTPUT_ROOT =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.2-contact-pages';
const MAX_CONTACT_PAGES = 5;
const COMPANY_CONCURRENCY = DEFAULT_LEAD_QUALIFICATION_LIMITS.websiteConcurrency;

const LINK_GROUPS = [
  {
    name: 'contact',
    weight: 100,
    pattern:
      /\b(?:contact|contacts|kontakt(?:ai|i|y|us)?|susisiek(?:ite|imas)?|reach us|get in touch|write to us)\b/i,
  },
  {
    name: 'company_information',
    weight: 80,
    pattern:
      /\b(?:about(?: us)?|company|apie(?: mus)?|įmonė|imone|legal|imprint|impressum|privacy|cookies|terms)\b/i,
  },
  {
    name: 'team_people',
    weight: 75,
    pattern:
      /\b(?:team|people|employees?|staff|management|leadership|komanda|darbuotojai|vadovybė|vadovybe|contacts? of|specialist)\b/i,
  },
  {
    name: 'departments',
    weight: 65,
    pattern:
      /\b(?:sales|pardavim(?:ai|ų|u)|export|eksport(?:as|o)?|wholesale|didmen(?:a|os)|b2b|business|purchas(?:e|ing)|procurement|support|service|marketing)\b/i,
  },
  {
    name: 'branches',
    weight: 55,
    pattern:
      /\b(?:branch(?:es)?|filial(?:as|ai|ų)|office(?:s)?|atstov(?:as|ai|ų)|representative|dealer(?:s)?|partner(?:s)?)\b/i,
  },
];

function parseArgs() {
  const index = process.argv.indexOf('--previous');
  return {
    previous: index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : PREVIOUS_RESULT,
    dryRun: process.argv.includes('--dry-run'),
  };
}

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

function textFromHtml(html) {
  return decodeEntities(maskHidden(html).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function attribute(attrs, name) {
  const match = new RegExp(
    `\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    'i',
  ).exec(attrs);
  return match === null
    ? null
    : decodeEntities(match[1] ?? match[2] ?? match[3] ?? '');
}

function isInternal(host, baseHost) {
  const clean = host.toLowerCase().replace(/^www\./, '');
  const base = baseHost.toLowerCase().replace(/^www\./, '');
  return clean === base || clean.endsWith(`.${base}`) || base.endsWith(`.${clean}`);
}

function isAssetPath(pathname) {
  return /\.(?:jpg|jpeg|png|gif|webp|svg|ico|css|js|pdf|zip|docx?|xlsx?|pptx?|mp4|mp3|woff2?|ttf)$/i.test(
    pathname,
  );
}

function scoreLink(url, anchorText) {
  const haystack = `${anchorText} ${url.pathname} ${url.search}`;
  let score = 0;
  const groups = [];
  for (const group of LINK_GROUPS) {
    if (group.pattern.test(haystack)) {
      score += group.weight;
      groups.push(group.name);
    }
  }
  return { score, groups };
}

function discoverLinks(html, baseUrl) {
  const base = new URL(baseUrl);
  const masked = maskHidden(html);
  const anchorPattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  const discovered = [];
  let match;
  while ((match = anchorPattern.exec(masked)) !== null) {
    const href = attribute(match[1] ?? '', 'href');
    if (href === null) continue;
    if (/^(?:mailto|tel|javascript|data):/i.test(href)) continue;
    let url;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    if (!isInternal(url.hostname, base.hostname)) continue;
    if (isAssetPath(url.pathname)) continue;
    url.hash = '';
    if (url.pathname === '/' || url.pathname === '') continue;
    if (url.href === base.href) continue;

    const anchorText = textFromHtml(match[2] ?? '');
    const scored = scoreLink(url, anchorText);
    if (scored.score === 0) continue;
    discovered.push({
      url: url.href,
      anchorText,
      score: scored.score,
      groups: scored.groups,
    });
  }

  const unique = new Map();
  for (const link of discovered) {
    const previous = unique.get(link.url);
    if (previous === undefined || previous.score < link.score) {
      unique.set(link.url, link);
    }
  }
  return [...unique.values()]
    .sort((left, right) => right.score - left.score || left.url.localeCompare(right.url))
    .slice(0, MAX_CONTACT_PAGES);
}

function normalizeEmail(value) {
  return value.trim().toLowerCase();
}

function normalizePhone(value) {
  const trimmed = value.trim().replace(/^tel:/i, '');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  if (!trimmed.startsWith('+') && !trimmed.startsWith('00')) return null;
  return `+${digits.replace(/^00/, '')}`;
}

function classificationFor(email, evidenceContext) {
  const local = email.split('@')[0] ?? '';
  const general = /^(?:info|contact|hello|office|admin|mail|email|enquiries|inquiries|reception)(?:[._-]|$)/i;
  const department =
    /^(?:sales|export|wholesale|b2b|business|purchas|procurement|support|service|orders|marketing|hr|jobs|career|accounting|finance)(?:[._-]|$)/i;
  if (general.test(local) && !department.test(local)) {
    return { classification: 'general', uncertain: false };
  }
  if (department.test(local)) {
    return { classification: 'department', uncertain: false };
  }
  if (/\b(?:director|manager|ceo|cto|cfo|founder|owner|partner|specialist|vadovas|vadovė|direktorius)\b/i.test(evidenceContext)) {
    return { classification: 'uncertain_named_or_role', uncertain: true };
  }
  return { classification: 'uncertain', uncertain: true };
}

function candidateSource(origin, candidate) {
  return {
    origin,
    method: candidate.method,
    sourceUrl: candidate.sourceUrl,
    evidence: candidate.evidence,
  };
}

function emptyCandidateGroups() {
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

function companyEmailRecord(company) {
  const original = company.homepage?.original ?? company.original;
  const originalEmails = new Set(
    original.emails.map((email) => normalizeEmail(email.value)),
  );
  const records = new Map();

  const add = (candidate, origin) => {
    const key = normalizeEmail(candidate.value);
    if (!records.has(key)) {
      const classification = classificationFor(
        key,
        candidate.evidence?.context ?? '',
      );
      records.set(key, {
        value: key,
        classification: classification.classification,
        uncertain: classification.uncertain,
        sources: [],
      });
    }
    const record = records.get(key);
    record.sources.push(candidateSource(origin, candidate));
  };

  for (const email of original.emails) {
    const candidate = {
      kind: 'email',
      value: email.value,
      normalized: normalizeEmail(email.value),
      method: 'stage04',
      sourceUrl: email.sourceUrl,
      evidence: {
        method: 'stage04',
        sourceUrl: email.sourceUrl,
        quote: email.value,
        context: 'Stage 04 contact',
        offset: null,
        offsetScope: 'html',
      },
    };
    add(candidate, 'stage04');
  }
  for (const candidate of company.homepage.candidates.emails) add(candidate, 'homepage');
  for (const page of company.contactPages) {
    for (const candidate of page.candidates.emails) add(candidate, 'contact_page');
  }

  return {
    unique: [...records.values()].sort((left, right) => left.value.localeCompare(right.value)),
    originalEmails,
  };
}

const args = parseArgs();
const startedAt = new Date();
const stamp = startedAt.toISOString().replace(/[:.]/g, '-');
const outputDir = join(OUTPUT_ROOT, stamp);
const htmlDir = join(outputDir, 'html');
const resultPath = join(outputDir, 'result.json');

const previous = JSON.parse(await readFile(args.previous, 'utf8'));
if (!Array.isArray(previous.companies) || previous.companies.length !== 77) {
  throw new Error('Previous homepage result does not contain 77 companies.');
}

const limits = { ...DEFAULT_LEAD_QUALIFICATION_LIMITS };
const client = new SafeHttpClient({
  timeoutMs: limits.websiteTimeoutMs,
  maxRedirects: limits.websiteMaxRedirects,
  maxBodyBytes: limits.websiteMaxBodyBytes,
});

if (!args.dryRun) {
  await mkdir(htmlDir, { recursive: true });
}

const companies = await mapConcurrent(
  previous.companies,
  COMPANY_CONCURRENCY,
  async (company) => {
    const companyStartedAt = Date.now();
    const homepageHtmlPath = company.rawHtmlArtifact
      ? join(PREVIOUS_ROOT, company.rawHtmlArtifact)
      : null;
    const discovered = [];
    let homepageHtml = null;
    let linkError = null;

    if (homepageHtmlPath !== null) {
      try {
        homepageHtml = await readFile(homepageHtmlPath, 'utf8');
        discovered.push(...discoverLinks(homepageHtml, company.fetchedUrl));
      } catch (error) {
        linkError = error instanceof Error ? error.message : String(error);
      }
    }

    const contactPages = [];
    if (!args.dryRun) {
      for (const [index, link] of discovered.entries()) {
        const pageStartedAt = Date.now();
        const page = {
          url: link.url,
          anchorText: link.anchorText,
          priority: link.groups,
          fetchedUrl: null,
          httpStatus: null,
          rawHtmlArtifact: null,
          error: null,
          candidates: emptyCandidateGroups(),
          durationMs: 0,
        };
        try {
          const response = await client.request(link.url);
          page.fetchedUrl = response.url;
          page.httpStatus = response.status;
          if (response.body.length > 0) {
            const fileName = `${safeFilePart(company.domain)}-${index + 1}.html`;
            await writeFile(join(htmlDir, fileName), response.body, 'utf8');
            page.rawHtmlArtifact = `html/${fileName}`;
          }
          if (response.status >= 200 && response.status < 300) {
            try {
              const extraction = extractContactCandidates({
                html: response.body,
                sourceUrl: response.url,
              });
              addCandidates(page.candidates, extraction.candidates);
            } catch (error) {
              page.error =
                `Extraction failed: ${error instanceof Error ? error.message : String(error)}`;
            }
          } else {
            page.error = `HTTP ${response.status}`;
          }
        } catch (error) {
          page.error = error instanceof Error ? error.message : String(error);
        }
        page.durationMs = Date.now() - pageStartedAt;
        contactPages.push(page);
      }
    }

    const homepageCandidates = emptyCandidateGroups();
    addCandidates(
      homepageCandidates,
      [
        ...(company.candidates?.emails ?? []),
        ...(company.candidates?.phones ?? []),
        ...(company.candidates?.postal_addresses ?? []),
        ...(company.candidates?.registration_identifiers ?? []),
      ],
    );

    const result = {
      domain: company.domain,
      companyName: company.companyName,
      homepage: {
        fetchedUrl: company.fetchedUrl ?? null,
        httpStatus: company.httpStatus ?? null,
        rawHtmlArtifact: company.rawHtmlArtifact ?? null,
        fetchError: company.fetchError ?? null,
        extractionError: company.extractionError ?? null,
        candidates: homepageCandidates,
        original: company.original,
      },
      discoveredLinks: discovered,
      contactPages,
      linkError,
      durationMs: Date.now() - companyStartedAt,
    };

    const emails = companyEmailRecord(result);
    result.uniqueEmails = emails.unique;
    return result;
  },
);

if (args.dryRun) {
  process.stdout.write(
    `${JSON.stringify({
      dryRun: true,
      previous: args.previous,
      outputDir,
      companies: companies.length,
      companiesWithSavedHomepage: companies.filter(
        (company) => company.homepage.rawHtmlArtifact !== null,
      ).length,
      companiesWithDiscoverableLinks: companies.filter(
        (company) => company.discoveredLinks.length > 0,
      ).length,
      totalSelectedPages: companies.reduce(
        (sum, company) => sum + company.discoveredLinks.length,
        0,
      ),
      perCompanyPageCounts: companies.reduce((counts, company) => {
        counts[company.discoveredLinks.length] =
          (counts[company.discoveredLinks.length] ?? 0) + 1;
        return counts;
      }, {}),
      maxPagesPerCompany: MAX_CONTACT_PAGES,
      concurrency: COMPANY_CONCURRENCY,
    }, null, 2)}\n`,
  );
  process.exitCode = 0;
} else {
  const emailPairs = companies.reduce(
    (sum, company) => sum + company.uniqueEmails.length,
    0,
  );
  const distribution = { '0': 0, '1': 0, '2-3': 0, '4-5': 0, '6+': 0 };
  for (const company of companies) {
    const count = company.uniqueEmails.length;
    if (count === 0) distribution['0'] += 1;
    else if (count === 1) distribution['1'] += 1;
    else if (count <= 3) distribution['2-3'] += 1;
    else if (count <= 5) distribution['4-5'] += 1;
    else distribution['6+'] += 1;
  }

  const emailClasses = {
    general: 0,
    department: 0,
    named_employee: 0,
    uncertain: 0,
  };
  let newlyDiscoveredEmails = 0;
  const uncertainAssociations = [];
  for (const company of companies) {
    const original = new Set(
      company.homepage.original.emails.map((email) => normalizeEmail(email.value)),
    );
    for (const email of company.uniqueEmails) {
      if (email.classification === 'general') emailClasses.general += 1;
      else if (email.classification === 'department') emailClasses.department += 1;
      else {
        emailClasses.uncertain += 1;
        uncertainAssociations.push({
          domain: company.domain,
          email: email.value,
          classification: email.classification,
          sources: email.sources,
        });
      }
      if (!original.has(email.value)) newlyDiscoveredEmails += 1;
    }
  }

  const withPhone = companies.filter(
    (company) =>
      company.homepage.original.phones.length > 0 ||
      company.homepage.candidates.phones.length > 0 ||
      company.contactPages.some((page) => page.candidates.phones.length > 0),
  ).length;
  const withAddress = companies.filter(
    (company) =>
      (typeof company.homepage.original.address === 'string' &&
        company.homepage.original.address.trim().length > 0) ||
      company.homepage.candidates.postal_addresses.length > 0 ||
      company.contactPages.some((page) => page.candidates.postal_addresses.length > 0),
  ).length;

  const byMethod = {};
  for (const method of ['json_ld', 'mailto', 'tel', 'visible_text']) {
    byMethod[method] = companies.reduce(
      (sum, company) => {
        const candidates = [
          ...company.homepage.candidates.emails,
          ...company.homepage.candidates.phones,
          ...company.homepage.candidates.postal_addresses,
          ...company.homepage.candidates.registration_identifiers,
          ...company.contactPages.flatMap((page) => [
            ...page.candidates.emails,
            ...page.candidates.phones,
            ...page.candidates.postal_addresses,
            ...page.candidates.registration_identifiers,
          ]),
        ];
        return sum + candidates.filter((candidate) => candidate.method === method).length;
      },
      0,
    );
  }

  const aggregates = {
    totalCompanies: companies.length,
    companiesWithAtLeastOneEmail: companies.filter(
      (company) => company.uniqueEmails.length > 0,
    ).length,
    totalUniqueCompanyEmailPairs: emailPairs,
    emailCountDistribution: distribution,
    emailClasses,
    newlyDiscoveredEmails,
    companiesWithPhone: withPhone,
    companiesWithAddress: withAddress,
    contactPagesAttempted: companies.reduce(
      (sum, company) => sum + company.contactPages.length,
      0,
    ),
    contactPagesFetched: companies.reduce(
      (sum, company) =>
        sum +
        company.contactPages.filter(
          (page) => page.httpStatus !== null && page.httpStatus >= 200 && page.httpStatus < 300,
        ).length,
      0,
    ),
    contactPagesFailed: companies.reduce(
      (sum, company) => sum + company.contactPages.filter((page) => page.error !== null).length,
      0,
    ),
    candidatesByMethod: byMethod,
  };

  const artifact = {
    stage: '05.1.2-contact-pages',
    generatedAt: new Date().toISOString(),
    previousResult: args.previous,
    homepageCountReused: companies.filter(
      (company) => company.homepage.rawHtmlArtifact !== null,
    ).length,
    maxContactPagesPerCompany: MAX_CONTACT_PAGES,
    limits: {
      companyConcurrency: COMPANY_CONCURRENCY,
      timeoutMs: limits.websiteTimeoutMs,
      maxRedirects: limits.websiteMaxRedirects,
      maxBodyBytes: limits.websiteMaxBodyBytes,
    },
    providerCalls: { exa: 0, llm: 0, firecrawl: 0 },
    aggregates,
    uncertainAssociations,
    companies,
  };

  await mkdir(htmlDir, { recursive: true });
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

