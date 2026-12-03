import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalisePhone,
  phoneCountryCandidates,
} from '../dist/modules/lead-qualification/lead-qualification.geography.js';

const CONTACT_PAGE_RESULT =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.2-contact-pages\\2026-11-27T08-13-13-568Z\\result.json';
const EXA_RESULT =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.3-exa\\2026-11-27T08-58-26-889Z\\result.json';
const OUTPUT_DIR =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.4-consolidated';

const TARGET_COUNTRY = 'LT';
const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'yahoo.com',
  'icloud.com',
  'proton.me',
]);
const EXAMPLE_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'example.test',
  'test',
  'invalid',
  'localhost',
]);
const SERVICE_DOMAINS = new Set([
  'sentry.io',
  'wixpress.com',
  'shopify.com',
  'myshopify.com',
  'wordpress.com',
  'judge.me',
  'cloudflare.com',
]);
const PLACEHOLDER_LOCALS = new Set([
  'name',
  'email',
  'your',
  'user',
  'test',
  'example',
  'noreply',
  'no-reply',
  'donotreply',
  'do-not-reply',
  'sentry',
  'wordpress',
  'wixpress',
  'notifications',
  'notify',
]);
const SERVICE_LOCALS = new Set([
  'sentry',
  'wixpress',
  'wordpress',
  'shopify',
  'noreply',
  'no-reply',
  'donotreply',
  'do-not-reply',
]);

const args = {
  contactPageResult: process.argv.includes('--contact-page')
    ? process.argv[process.argv.indexOf('--contact-page') + 1]
    : CONTACT_PAGE_RESULT,
  exaResult: process.argv.includes('--exa')
    ? process.argv[process.argv.indexOf('--exa') + 1]
    : EXA_RESULT,
  dryRun: process.argv.includes('--dry-run'),
};

const startedAt = new Date();
const stamp = startedAt.toISOString().replace(/[:.]/g, '-');
const outputDir = join(OUTPUT_DIR, stamp);
const resultPath = join(outputDir, 'result.json');

function normalizeEmail(value) {
  const normalized = value
    .trim()
    .replace(/^mailto:/i, '')
    .split('?')[0]
    .replace(/[),.;:]+$/, '')
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return null;
  return normalized;
}

function normalizeAddress(value) {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function hostOf(value) {
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

function isCompanyHost(sourceUrl, domain) {
  const host = hostOf(sourceUrl);
  if (host === null) return false;
  const base = domain.toLowerCase().replace(/^www\./, '');
  return host === base || host.endsWith(`.${base}`);
}

function emailDomain(value) {
  return value.slice(value.lastIndexOf('@') + 1).toLowerCase();
}

function isCompanyEmailDomain(value, domain) {
  const email = emailDomain(value);
  const base = domain.toLowerCase().replace(/^www\./, '');
  return email === base || email.endsWith(`.${base}`);
}

function emailRemovalReason(value) {
  const email = emailDomain(value);
  const local = value.split('@')[0] ?? '';
  if (EXAMPLE_DOMAINS.has(email) || email.endsWith('.test') || email.endsWith('.invalid')) {
    return 'placeholder_or_example_domain';
  }
  if (PLACEHOLDER_LOCALS.has(local)) return 'placeholder_local_part';
  if (SERVICE_DOMAINS.has(email) || [...SERVICE_DOMAINS].some((domain) => email.endsWith(`.${domain}`))) {
    return 'unrelated_service_or_widget_domain';
  }
  if (SERVICE_LOCALS.has(local) && !isCompanyEmailDomain(value, value)) {
    return 'unrelated_service_or_widget_local_part';
  }
  return null;
}

function addSource(record, origin, candidate, fallbackSourceUrl = null) {
  record.sources.push({
    origin,
    method: candidate.method ?? 'stage04',
    sourceUrl: candidate.sourceUrl ?? fallbackSourceUrl,
    evidence: candidate.evidence ?? {
      method: 'stage04',
      sourceUrl: fallbackSourceUrl,
      quote: candidate.value ?? null,
      context: 'Stage 04 profile',
      offset: null,
      offsetScope: 'html',
    },
  });
}

function emptyCompany(company) {
  return {
    domain: company.domain,
    companyName: company.companyName,
    emails: [],
    phones: [],
    addresses: [],
    registrationIdentifiers: [],
    removedContacts: [],
    uncertainContacts: [],
  };
}

function emailOwnership(sourceUrl, value, domain) {
  if (!isCompanyHost(sourceUrl, domain)) return 'uncertain';
  if (
    isCompanyEmailDomain(value, domain) ||
    FREE_EMAIL_DOMAINS.has(emailDomain(value))
  ) {
    return 'confirmed';
  }
  return 'uncertain';
}

function addEmail(target, origin, candidate, domain, fallbackSourceUrl) {
  const normalized = normalizeEmail(candidate.value);
  if (normalized === null) {
    target.removedContacts.push({
      kind: 'email',
      value: candidate.value,
      reason: 'invalid_syntax',
      source: candidate.sourceUrl ?? fallbackSourceUrl,
      evidence: candidate.evidence ?? null,
    });
    return;
  }
  const removal = emailRemovalReason(normalized);
  if (removal !== null) {
    target.removedContacts.push({
      kind: 'email',
      value: normalized,
      reason: removal,
      source: candidate.sourceUrl ?? fallbackSourceUrl,
      evidence: candidate.evidence ?? null,
    });
    return;
  }

  const existing = target.emails.find((email) => email.value === normalized);
  if (existing === undefined) {
    target.emails.push({
      value: normalized,
      ownership: emailOwnership(candidate.sourceUrl ?? fallbackSourceUrl, normalized, domain),
      sources: [],
    });
  }
  const record = target.emails.find((email) => email.value === normalized);
  addSource(record, origin, candidate, fallbackSourceUrl);
}

function addPhone(target, origin, candidate, domain, fallbackSourceUrl) {
  const normalizedValue = candidate.normalized ?? normalisePhone(candidate.value);
  if (normalizedValue === null) {
    target.removedContacts.push({
      kind: 'phone',
      value: candidate.value,
      reason: 'invalid_syntax',
      source: candidate.sourceUrl ?? fallbackSourceUrl,
      evidence: candidate.evidence ?? null,
    });
    return;
  }
  const existing = target.phones.find((phone) => phone.normalized === normalizedValue);
  if (existing === undefined) {
    target.phones.push({
      normalized: normalizedValue,
      originalValues: [candidate.value],
      countries: phoneCountryCandidates(normalizedValue),
      sources: [],
    });
  }
  const record = target.phones.find((phone) => phone.normalized === normalizedValue);
  if (!record.originalValues.includes(candidate.value)) {
    record.originalValues.push(candidate.value);
  }
  addSource(record, origin, candidate, fallbackSourceUrl);
}

function addAddress(target, origin, candidate, domain, fallbackSourceUrl) {
  const value = typeof candidate.value === 'string' ? candidate.value.trim() : '';
  if (value.length === 0) return;
  const existing = target.addresses.find(
    (address) => normalizeAddress(address.value) === normalizeAddress(value),
  );
  if (existing === undefined) {
    target.addresses.push({
      value,
      structured: candidate.structured ?? null,
      sources: [],
    });
  }
  const record = target.addresses.find(
    (address) => normalizeAddress(address.value) === normalizeAddress(value),
  );
  addSource(record, origin, candidate, fallbackSourceUrl);
}

function addRegistration(target, origin, candidate, domain, fallbackSourceUrl) {
  const value = String(candidate.value).trim();
  if (value.length === 0) return;
  const kind = candidate.identifierKind ?? 'identifier';
  const existing = target.registrationIdentifiers.find(
    (registration) =>
      registration.value.toLowerCase() === value.toLowerCase() &&
      registration.kind === kind,
  );
  if (existing === undefined) {
    target.registrationIdentifiers.push({
      value,
      kind,
      sources: [],
    });
  }
  const record = target.registrationIdentifiers.find(
    (registration) =>
      registration.value.toLowerCase() === value.toLowerCase() &&
      registration.kind === kind,
  );
  addSource(record, origin, candidate, fallbackSourceUrl);
}

function addGroups(target, origin, groups, domain, fallbackSourceUrl) {
  for (const candidate of groups.emails ?? []) {
    addEmail(target, origin, candidate, domain, fallbackSourceUrl);
  }
  for (const candidate of groups.phones ?? []) {
    addPhone(target, origin, candidate, domain, fallbackSourceUrl);
  }
  for (const candidate of groups.postal_addresses ?? []) {
    addAddress(target, origin, candidate, domain, fallbackSourceUrl);
  }
  for (const candidate of groups.registration_identifiers ?? []) {
    addRegistration(target, origin, candidate, domain, fallbackSourceUrl);
  }
}

const contactPage = JSON.parse(await readFile(args.contactPageResult, 'utf8'));
const exa = JSON.parse(await readFile(args.exaResult, 'utf8'));
if (!Array.isArray(contactPage.companies) || contactPage.companies.length !== 77) {
  throw new Error('Contact-page result must contain 77 companies.');
}
const exaByDomain = new Map(exa.companies.map((company) => [company.domain, company]));

const companies = contactPage.companies.map((company) => {
  const target = emptyCompany(company);
  const original = company.homepage.original;

  for (const email of original.emails) {
    addEmail(
      target,
      'stage04',
      {
        kind: 'email',
        value: email.value,
        method: 'stage04',
        sourceUrl: email.sourceUrl,
        evidence: {
          method: 'stage04',
          sourceUrl: email.sourceUrl,
          quote: email.value,
          context: 'Stage 04 profile contact',
          offset: null,
          offsetScope: 'html',
        },
      },
      company.domain,
      company.homepage.fetchedUrl,
    );
  }
  for (const phone of original.phones) {
    addPhone(
      target,
      'stage04',
      {
        kind: 'phone',
        value: phone.value,
        normalized: phone.normalised,
        method: 'stage04',
        sourceUrl: phone.sourceUrl,
        evidence: {
          method: 'stage04',
          sourceUrl: phone.sourceUrl,
          quote: phone.value,
          context: 'Stage 04 profile contact',
          offset: null,
          offsetScope: 'html',
        },
      },
      company.domain,
      company.homepage.fetchedUrl,
    );
  }
  if (typeof original.address === 'string' && original.address.trim().length > 0) {
    addAddress(
      target,
      'stage04',
      {
        kind: 'postal_address',
        value: original.address,
        method: 'stage04',
        sourceUrl: company.homepage.fetchedUrl,
        structured: {
          streetAddress: original.address,
          addressLocality: original.city ?? undefined,
          addressCountry: original.country ?? undefined,
        },
        evidence: {
          method: 'stage04',
          sourceUrl: company.homepage.fetchedUrl,
          quote: original.address,
          context: 'Stage 04 profile address',
          offset: null,
          offsetScope: 'html',
        },
      },
      company.domain,
      company.homepage.fetchedUrl,
    );
  }
  for (const identifier of original.registrationIdentifiers ?? []) {
    addRegistration(
      target,
      'stage04',
      {
        kind: 'registration_identifier',
        value: identifier,
        identifierKind: 'stage04_identifier',
        method: 'stage04',
        sourceUrl: company.homepage.fetchedUrl,
        evidence: {
          method: 'stage04',
          sourceUrl: company.homepage.fetchedUrl,
          quote: identifier,
          context: 'Stage 04 registration identity',
          offset: null,
          offsetScope: 'html',
        },
      },
      company.domain,
      company.homepage.fetchedUrl,
    );
  }

  addGroups(
    target,
    'homepage',
    company.homepage.candidates,
    company.domain,
    company.homepage.fetchedUrl,
  );
  for (const page of company.contactPages) {
    addGroups(
      target,
      'contact_page',
      page.candidates,
      company.domain,
      page.fetchedUrl ?? page.url,
    );
  }

  const exaCompany = exaByDomain.get(company.domain);
  if (exaCompany !== undefined) {
    for (const page of exaCompany.fetchedPages) {
      addGroups(
        target,
        'exa',
        page.acceptedCandidates,
        company.domain,
        page.fetchedUrl ?? page.url,
      );
    }
  }

  for (const email of target.emails) {
    if (email.ownership === 'uncertain') {
      target.uncertainContacts.push({
        kind: 'email',
        value: email.value,
        sources: email.sources,
      });
    }
  }

  target.phones = target.phones.map((phone) => ({
    ...phone,
    foreign: phone.countries.length > 0 && !phone.countries.includes(TARGET_COUNTRY),
    local: phone.countries.includes(TARGET_COUNTRY),
  }));
  target.foreignTelephones = target.phones.filter((phone) => phone.foreign);
  target.localTelephones = target.phones.filter((phone) => phone.local);

  return target;
});

const companiesWithEmail = companies.filter((company) => company.emails.length > 0);
const companiesWithoutEmail = companies.filter((company) => company.emails.length === 0);
const uniquePairs = companies.reduce((sum, company) => sum + company.emails.length, 0);
const removedEmailCounts = { placeholder: 0, unrelated: 0, invalid: 0 };
for (const company of companies) {
  for (const removed of company.removedContacts) {
    if (removed.kind !== 'email') continue;
    if (removed.reason.startsWith('placeholder')) removedEmailCounts.placeholder += 1;
    else if (removed.reason.startsWith('unrelated')) removedEmailCounts.unrelated += 1;
    else removedEmailCounts.invalid += 1;
  }
}
const uncertainContacts = companies.flatMap((company) =>
  company.uncertainContacts.map((contact) => ({
    domain: company.domain,
    ...contact,
  })),
);
const companiesWithForeign = companies.filter(
  (company) => company.foreignTelephones.length > 0,
);
const companiesWithBoth = companies.filter(
  (company) =>
    company.foreignTelephones.length > 0 && company.localTelephones.length > 0,
);
const companiesWithoutTelephone = companies.filter(
  (company) => company.phones.length === 0,
);
const foreignTelephoneCases = companiesWithForeign.map((company) => ({
  domain: company.domain,
  companyName: company.companyName,
  localTelephones: company.localTelephones.map((phone) => ({
    normalized: phone.normalized,
    countries: phone.countries,
    sources: phone.sources,
  })),
  foreignTelephones: company.foreignTelephones.map((phone) => ({
    normalized: phone.normalized,
    countries: phone.countries,
    sources: phone.sources,
  })),
}));

const summary = {
  companies: companies.length,
  companiesWithEmail: companiesWithEmail.length,
  companiesWithoutEmail: companiesWithoutEmail.length,
  totalUniqueCompanyEmailPairs: uniquePairs,
  removedEmailCounts,
  removedEmailTotal:
    removedEmailCounts.placeholder + removedEmailCounts.unrelated + removedEmailCounts.invalid,
  uncertainContactCount: uncertainContacts.length,
  companiesWithTelephone: companies.filter((company) => company.phones.length > 0).length,
  companiesWithoutTelephone: companiesWithoutTelephone.length,
  companiesWithForeignTelephoneCodes: companiesWithForeign.length,
  companiesWithBothLocalAndForeignTelephoneCodes: companiesWithBoth.length,
};

const artifact = {
  stage: '05.1.4',
  generatedAt: new Date().toISOString(),
  inputs: {
    contactPageResult: args.contactPageResult,
    exaResult: args.exaResult,
  },
  normalization: {
    targetTelephoneCountry: TARGET_COUNTRY,
    freeEmailDomainsPreserved: [...FREE_EMAIL_DOMAINS],
    exampleDomains: [...EXAMPLE_DOMAINS],
    serviceDomainsRemoved: [...SERVICE_DOMAINS],
    placeholderLocalsRemoved: [...PLACEHOLDER_LOCALS],
  },
  summary,
  foreignTelephoneCases,
  companies,
};

if (args.dryRun) {
  process.stdout.write(`${JSON.stringify({ dryRun: true, outputDir, summary }, null, 2)}\n`);
} else {
  await mkdir(outputDir, { recursive: true });
  await writeFile(resultPath, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
  process.stdout.write(
    `${JSON.stringify({
      status: 'complete',
      resultPath,
      summary,
      foreignTelephoneCaseCount: foreignTelephoneCases.length,
    }, null, 2)}\n`,
  );
}




