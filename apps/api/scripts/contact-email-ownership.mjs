import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const INPUT =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.5-final\\2026-11-27T09-50-26-560Z\\result.json';
const OUTPUT_ROOT =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.5b-email-ownership';

const PARTNER_PATH =
  /(?:partner|distributor|dealer|reseller|representative|atstov|filial|branch|where-to-buy|network|agent|import)/i;
const OFFICIAL_PATH =
  /(?:contact|kontakt|about|apie|legal|imprint|impressum|team|people|employee|management|vadov|company|imone|rekvizitai|susisiek)/i;
const CONTACT_CONTEXT =
  /\b(?:contact|kontakt|email|e-mail|mail|telefon|phone|tel\.?|susisiek|rašyk|parodyk|general|sales|office)\b/i;

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

const args = {
  input: argument('--input', INPUT),
  dryRun: process.argv.includes('--dry-run'),
};
const startedAt = new Date();
const stamp = startedAt.toISOString().replace(/[:.]/g, '-');
const outputDir = join(OUTPUT_ROOT, stamp);
const resultPath = join(outputDir, 'result.json');

const source = JSON.parse(await readFile(args.input, 'utf8'));
if (!Array.isArray(source.companies) || source.companies.length !== 77) {
  throw new Error('Input must contain 77 companies.');
}

function urlOf(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function hostOf(value) {
  const url = urlOf(value);
  return url === null ? null : url.hostname.toLowerCase().replace(/^www\./, '');
}

function pathOf(value) {
  const url = urlOf(value);
  return url === null ? '' : url.pathname.toLowerCase();
}

function isCompanyHost(sourceUrl, domain) {
  const host = hostOf(sourceUrl);
  if (host === null) return false;
  const base = domain.toLowerCase().replace(/^www\./, '');
  return host === base || host.endsWith(`.${base}`);
}

function isPartnerSource(sourceUrl) {
  return PARTNER_PATH.test(pathOf(sourceUrl));
}

function hasCompanyAssociation(sourceUrl, domain, companyName, context) {
  const lower = (context ?? '').toLowerCase();
  const candidates = [
    companyName?.toLowerCase(),
    domain.toLowerCase(),
    domain.split('.')[0].toLowerCase(),
  ].filter((value) => typeof value === 'string' && value.length >= 4);
  if (isCompanyHost(sourceUrl, domain)) return true;
  return candidates.some((candidate) => lower.includes(candidate));
}

function sourceIsUsable(source, company) {
  if (typeof source.sourceUrl !== 'string') return false;
  if (isPartnerSource(source.sourceUrl)) return false;
  const context = source.evidence?.context ?? '';
  const companyHost = isCompanyHost(source.sourceUrl, company.domain);
  if (companyHost) {
    return (
      OFFICIAL_PATH.test(pathOf(source.sourceUrl)) ||
      source.method === 'json_ld' ||
      CONTACT_CONTEXT.test(context)
    );
  }
  return hasCompanyAssociation(
    source.sourceUrl,
    company.domain,
    company.companyName,
    context,
  );
}

function sourceIsPartner(source) {
  return typeof source.sourceUrl === 'string' && isPartnerSource(source.sourceUrl);
}

function classifyEmail(email, company) {
  const sources = Array.isArray(email.sources) ? email.sources : [];
  const usable = sources.filter((source) => sourceIsUsable(source, company));
  const partner = sources.filter(sourceIsPartner);
  const classification =
    usable.length > 0 ? 'usable' : partner.length > 0 ? 'partner' : 'uncertain';
  return {
    value: email.value,
    classification,
    employeeName: null,
    employeePosition: null,
    employeeAssociation: 'unknown',
    sources,
  };
}

function compactCompany(company) {
  const beforeUsable = company.communicationReadyEmails.length;
  const beforeUncertain = company.emails.uncertain.length;
  const afterEmails = [
    ...company.emails.confirmed,
    ...company.emails.uncertain,
  ].map((email) => classifyEmail(email, company));
  const usableEmails = afterEmails.filter((email) => email.classification === 'usable');
  const partnerEmails = afterEmails.filter((email) => email.classification === 'partner');
  const uncertainEmails = afterEmails.filter(
    (email) => email.classification === 'uncertain',
  );

  const foreignExclusion = company.telephoneAssessment?.foreignExclusion === true;
  const exclusionReason =
    usableEmails.length === 0
      ? 'MISSING_USABLE_COMPANY_EMAIL'
      : foreignExclusion
        ? 'FOREIGN_TELEPHONE_NO_TARGET_ESTABLISHMENT'
        : null;

  return {
    domain: company.domain,
    companyName: company.companyName,
    before: {
      status: company.status,
      exclusionReason: company.exclusionReason,
      usableEmails: beforeUsable,
      uncertainEmails: beforeUncertain,
    },
    after: {
      status: exclusionReason === null ? 'retained' : 'excluded',
      exclusionReason,
      usableEmails: usableEmails.map((email) => email.value),
      partnerEmails: partnerEmails.map((email) => email.value),
      uncertainEmails: uncertainEmails.map((email) => email.value),
      usableEmailCount: usableEmails.length,
      partnerEmailCount: partnerEmails.length,
      uncertainEmailCount: uncertainEmails.length,
    },
    emails: afterEmails,
    telephoneAssessment: company.telephoneAssessment,
    telephoneFilterChanged: false,
  };
}

const companies = source.companies.map(compactCompany);
const retained = companies.filter((company) => company.after.status === 'retained');
const excluded = companies.filter((company) => company.after.status === 'excluded');
const missing = excluded.filter(
  (company) => company.after.exclusionReason === 'MISSING_USABLE_COMPANY_EMAIL',
);
const foreign = excluded.filter(
  (company) =>
    company.after.exclusionReason === 'FOREIGN_TELEPHONE_NO_TARGET_ESTABLISHMENT',
);
const usablePairs = companies.reduce(
  (sum, company) => sum + company.after.usableEmailCount,
  0,
);
const partnerPairs = companies.reduce(
  (sum, company) => sum + company.after.partnerEmailCount,
  0,
);
const uncertainPairs = companies.reduce(
  (sum, company) => sum + company.after.uncertainEmailCount,
  0,
);
const before = source.summary;
const after = {
  companies: companies.length,
  companiesWithUsableEmail: companies.filter(
    (company) => company.after.usableEmailCount > 0,
  ).length,
  totalUsableUniqueCompanyEmailPairs: usablePairs,
  partnerDistributorEmailPairs: partnerPairs,
  uncertainEmailPairs: uncertainPairs,
  retainedCompanies: retained.length,
  excludedCompanies: excluded.length,
  exclusionsMissingUsableEmail: missing.length,
  exclusionsForeignTelephone: foreign.length,
};

const artifact = {
  stage: '05.1.5b',
  generatedAt: new Date().toISOString(),
  input: args.input,
  rules: {
    usable:
      'official company contact/legal/about/team page presented as company contacts, structured company contact, or external source explicitly associating the company',
    partner:
      'all supporting source pages are partner/distributor/representative pages',
    uncertain:
      'no usable official/company-associated source and no partner classification',
    freeMail:
      'free-mail provider alone neither confirms nor rejects ownership',
    employee:
      'employee names/positions remain unknown; no association invented',
    telephone: '05.1.5 telephone assessment copied unchanged',
  },
  before,
  after,
  companies,
};

if (args.dryRun) {
  process.stdout.write(
    `${JSON.stringify({ dryRun: true, outputDir, before, after }, null, 2)}\n`,
  );
} else {
  await mkdir(outputDir, { recursive: true });
  await writeFile(resultPath, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
  process.stdout.write(
    `${JSON.stringify({
      status: 'complete',
      resultPath,
      before,
      after,
    }, null, 2)}\n`,
  );
}
