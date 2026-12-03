import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  resolveCountryCode,
} from '../dist/modules/lead-qualification/lead-qualification.geography.js';

const INPUT =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.4-consolidated\\2026-11-27T09-38-48-074Z\\result.json';
const OUTPUT_ROOT =
  'C:\\Users\\msmig\\Projektai\\_backupsForProjects\\SDR-007A-05.1.5-final';

const SUPPORTED_PHONE_METHODS = new Set([
  'stage04',
  'tel',
  'visible_text',
  'json_ld',
]);

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1]
    ? process.argv[index + 1]
    : fallback;
}

const args = {
  input: argument('--input', INPUT),
  targetCountry: argument('--target-country', ''),
  targetCode: argument('--target-code', ''),
  dryRun: process.argv.includes('--dry-run'),
};
if (!args.targetCountry) throw new Error('--target-country is required.');
const targetCode =
  args.targetCode.toUpperCase() || resolveCountryCode(args.targetCountry);
if (!targetCode) {
  throw new Error(`Could not resolve target country: ${args.targetCountry}`);
}

const source = JSON.parse(await readFile(args.input, 'utf8'));
if (!Array.isArray(source.companies) || source.companies.length !== 77) {
  throw new Error('Consolidated result must contain 77 companies.');
}

const startedAt = new Date();
const stamp = startedAt.toISOString().replace(/[:.]/g, '-');
const outputDir = join(OUTPUT_ROOT, stamp);
const resultPath = join(outputDir, 'result.json');

function supportedPhone(phone) {
  if (!Array.isArray(phone.sources) || phone.sources.length === 0) return false;
  return phone.sources.some((source) =>
    SUPPORTED_PHONE_METHODS.has(source.method),
  );
}

function countryCodeForAddress(address) {
  const country = address.structured?.addressCountry;
  if (typeof country !== 'string' || country.trim().length === 0) return null;
  return resolveCountryCode(country);
}

function compactPhone(phone) {
  return {
    normalized: phone.normalized,
    originalValues: phone.originalValues,
    countries: phone.countries,
    sources: phone.sources,
  };
}

const companies = source.companies.map((company) => {
  const confirmedEmails = company.emails.filter(
    (email) => email.ownership === 'confirmed',
  );
  const uncertainEmails = company.emails.filter(
    (email) => email.ownership === 'uncertain',
  );

  const supportedPhones = company.phones.filter(supportedPhone);
  const unsupportedPhones = company.phones.filter(
    (phone) => !supportedPhone(phone),
  );
  const phones = supportedPhones.map((phone) => {
    const local = phone.countries.includes(targetCode);
    const reliableForeign =
      !local &&
      Array.isArray(phone.countries) &&
      phone.countries.length === 1;
    const ambiguous =
      !local && Array.isArray(phone.countries) && phone.countries.length !== 1;
    return {
      ...phone,
      local,
      reliableForeign,
      ambiguous,
      foreign:
        !local && Array.isArray(phone.countries) && phone.countries.length > 0,
    };
  });

  const targetAddressEvidence = company.addresses.filter((address) => {
    const code = countryCodeForAddress(address);
    return code === targetCode;
  });
  const targetTelephoneEvidence = phones.filter((phone) => phone.local);
  const foreignTelephones = phones.filter((phone) => phone.foreign);
  const reliableForeignTelephones = phones.filter(
    (phone) => phone.reliableForeign,
  );
  const ambiguousTelephones = phones.filter((phone) => phone.ambiguous);

  const foreignExclusion =
    confirmedEmails.length > 0 &&
    targetTelephoneEvidence.length === 0 &&
    targetAddressEvidence.length === 0 &&
    phones.length > 0 &&
    foreignTelephones.length === phones.length &&
    reliableForeignTelephones.length === phones.length &&
    ambiguousTelephones.length === 0;

  const exclusionReason =
    confirmedEmails.length === 0
      ? 'MISSING_USABLE_COMPANY_EMAIL'
      : foreignExclusion
        ? 'FOREIGN_TELEPHONE_NO_TARGET_ESTABLISHMENT'
        : null;

  return {
    domain: company.domain,
    companyName: company.companyName,
    status: exclusionReason === null ? 'retained' : 'excluded',
    exclusionReason,
    communicationReadyEmails: exclusionReason === null ? confirmedEmails : [],
    emails: {
      confirmed: confirmedEmails,
      uncertain: uncertainEmails,
    },
    phones: {
      supported: phones.map(compactPhoneWithFlags),
      unsupported: unsupportedPhones,
    },
    addresses: company.addresses,
    registrationIdentifiers: company.registrationIdentifiers,
    removedContacts: company.removedContacts,
    telephoneAssessment: {
      targetCountry: args.targetCountry,
      targetCode,
      targetTelephoneCount: targetTelephoneEvidence.length,
      foreignTelephoneCount: foreignTelephones.length,
      reliableForeignTelephoneCount: reliableForeignTelephones.length,
      ambiguousTelephoneCount: ambiguousTelephones.length,
      targetAddressEvidenceCount: targetAddressEvidence.length,
      foreignExclusion,
    },
  };
});

function compactPhoneWithFlags(phone) {
  return {
    normalized: phone.normalized,
    originalValues: phone.originalValues,
    countries: phone.countries,
    local: phone.local,
    reliableForeign: phone.reliableForeign,
    ambiguous: phone.ambiguous,
    sources: phone.sources,
  };
}

const retained = companies.filter((company) => company.status === 'retained');
const excluded = companies.filter((company) => company.status === 'excluded');
const missingEmail = excluded.filter(
  (company) => company.exclusionReason === 'MISSING_USABLE_COMPANY_EMAIL',
);
const foreignExcluded = excluded.filter(
  (company) => company.exclusionReason === 'FOREIGN_TELEPHONE_NO_TARGET_ESTABLISHMENT',
);
const communicationReadyPairs = retained.reduce(
  (sum, company) => sum + company.communicationReadyEmails.length,
  0,
);
const uncertainEmailPairs = companies.reduce(
  (sum, company) => sum + company.emails.uncertain.length,
  0,
);
const companiesWithForeignTelephone = companies.filter(
  (company) => company.telephoneAssessment.foreignTelephoneCount > 0,
);
const companiesWithBothTelephoneTypes = companiesWithForeignTelephone.filter(
  (company) =>
    company.telephoneAssessment.targetTelephoneCount > 0 &&
    company.telephoneAssessment.foreignTelephoneCount > 0,
);
const companiesWithoutTelephone = companies.filter(
  (company) => company.phones.supported.length === 0,
);

const summary = {
  companies: companies.length,
  retainedCompanies: retained.length,
  excludedCompanies: excluded.length,
  exclusionsMissingUsableEmail: missingEmail.length,
  exclusionsForeignTelephone: foreignExcluded.length,
  communicationReadyUniqueCompanyEmailPairs: communicationReadyPairs,
  uncertainEmailPairs,
  companiesWithForeignTelephoneCodes: companiesWithForeignTelephone.length,
  companiesWithBothLocalAndForeignTelephoneCodes: companiesWithBothTelephoneTypes.length,
  companiesWithoutTelephone: companiesWithoutTelephone.length,
};

const foreignTelephoneCases = companiesWithForeignTelephone.map((company) => ({
  domain: company.domain,
  companyName: company.companyName,
  status: company.status,
  exclusionReason: company.exclusionReason,
  localTelephoneCount: company.telephoneAssessment.targetTelephoneCount,
  foreignTelephoneCount: company.telephoneAssessment.foreignTelephoneCount,
  reliableForeignTelephoneCount: company.telephoneAssessment.reliableForeignTelephoneCount,
  ambiguousTelephoneCount: company.telephoneAssessment.ambiguousTelephoneCount,
  phones: company.phones.supported
    .filter((phone) => phone.foreign)
    .map((phone) => ({
      normalized: phone.normalized,
      countries: phone.countries,
      reliableForeign: phone.reliableForeign,
      ambiguous: phone.ambiguous,
      sources: phone.sources,
    })),
}));

const artifact = {
  stage: '05.1.5',
  generatedAt: new Date().toISOString(),
  input: args.input,
  target: {
    country: args.targetCountry,
    code: targetCode,
  },
  rules: {
    communicationReady: 'confirmed company ownership only',
    uncertainOwnership: 'preserved separately, never communication-ready',
    telephone:
      'supported explicit telephone context; local telephone or target address prevents foreign-only exclusion; ambiguous/missing/unsupported telephone does not exclude',
  },
  summary,
  foreignTelephoneCases,
  companies,
};

if (args.dryRun) {
  process.stdout.write(
    `${JSON.stringify({ dryRun: true, outputDir, summary, foreignTelephoneCases: foreignTelephoneCases.length }, null, 2)}\n`,
  );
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
