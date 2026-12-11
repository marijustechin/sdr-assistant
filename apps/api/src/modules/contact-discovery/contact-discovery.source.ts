import { createHash } from 'node:crypto';

import type {
  ResearchClassification,
  ResearchRecord,
  ResearchSource,
  SourceCompany,
} from './contact-discovery.types.js';
import {
  ownerCompanyNamesFromAccount,
  ownerDomainsFromAddress,
} from './contact-discovery.owner.js';
import { hostOf, normalizeWebsite } from './contact-discovery.validator.js';

export class ContactDiscoveryInputError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ContactDiscoveryInputError';
    this.code = code;
  }
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function summaryNoteFor(
  summary: string,
  companyName: string,
): string | null {
  const target = fold(companyName);
  const line = summary
    .split('\n')
    .find((candidate) => fold(candidate).includes(target));

  if (line === undefined) return null;

  return line
    .split('|')
    .map((cell) => cell.trim())
    .filter((cell) => cell.length > 0)
    .join(' — ')
    .slice(0, 900);
}

function classificationOf(value: unknown): ResearchClassification {
  return typeof value === 'string' && value.length > 0 ? value : 'UNKNOWN';
}

function parseCompany(
  value: unknown,
  index: number,
  summary: string,
): SourceCompany {
  const record = asRecord(value);
  if (record === null || typeof record.name !== 'string') {
    throw new ContactDiscoveryInputError(
      'INVALID_COMPANY',
      'A Research company entry is invalid.',
    );
  }

  const name = record.name.trim();
  if (name.length === 0) {
    throw new ContactDiscoveryInputError(
      'INVALID_COMPANY',
      'A Research company has no name.',
    );
  }

  const website =
    typeof record.website === 'string' && record.website.trim().length > 0
      ? record.website.trim()
      : null;
  const normalizedWebsite = normalizeWebsite(website);
  const evidenceUrls = Array.isArray(record.evidenceUrls)
    ? record.evidenceUrls.filter(
        (url): url is string => typeof url === 'string' && url.length > 0,
      )
    : [];

  const domain =
    hostOf(normalizedWebsite ?? '') ??
    hostOf(evidenceUrls[0] ?? '') ??
    `unknown-${index}`;

  const company = {
    name,
    website,
    domain,
    country: typeof record.country === 'string' ? record.country : null,
    researchClassification: classificationOf(
      record.proposedRelevance ?? record.section,
    ),
    evidenceUrls,
  };

  return {
    sourceIndex: index,
    key: `company:${index}:${domain}`,
    name,
    website,
    domain,
    country: company.country,
    researchClassification: company.researchClassification,
    evidenceUrls,
    researchNote: summaryNoteFor(summary, name),
    profileHash: sha256(JSON.stringify(company)),
  };
}

/**
 * Reads only the persisted Research V2 result. The deleted fields are limited
 * to what Contact Discovery actually uses; rawResponse and the Research prompt
 * stay untouched.
 */
export function parseResearchSource(
  research: ResearchRecord,
  maxCompanies: number,
): ResearchSource {
  if (research.result === null) {
    throw new ContactDiscoveryInputError(
      'RESULT_MISSING',
      'The research has no persisted result.',
    );
  }

  const result = asRecord(research.result);
  if (result === null || result.schemaVersion !== 2) {
    throw new ContactDiscoveryInputError(
      'RESULT_NOT_V2',
      'Contact Discovery V3 requires a Research V2 result.',
    );
  }

  if (!Array.isArray(result.companies)) {
    throw new ContactDiscoveryInputError(
      'COMPANIES_MISSING',
      'The Research V2 result has no companies array.',
    );
  }

  if (result.companies.length === 0) {
    throw new ContactDiscoveryInputError(
      'NO_COMPANIES',
      'The Research V2 result contains no companies.',
    );
  }

  if (result.companies.length > maxCompanies) {
    throw new ContactDiscoveryInputError(
      'TOO_MANY_COMPANIES',
      'The source exceeds the maximum company count.',
    );
  }

  const summary = typeof result.summary === 'string' ? result.summary : '';
  const companies = result.companies.map((company, index) =>
    parseCompany(company, index, summary),
  );

  const inputFingerprint = sha256(
    JSON.stringify({
      productName: research.productName,
      productDescription: research.productDescription,
      commercialContext:
        research.commercialContext || research.productCommercialContext,
      targetCountry: research.country,
      summary,
      companies: companies.map((company) => ({
        name: company.name,
        website: company.website,
        country: company.country,
        classification: company.researchClassification,
        evidenceUrls: company.evidenceUrls,
      })),
    }),
  );

  return {
    researchId: research.id,
    productName: research.productName,
    productDescription: research.productDescription,
    commercialContext:
      research.commercialContext || research.productCommercialContext,
    targetCountry: research.country,
    summary,
    companies,
    resultSchemaVersion: 2,
    inputFingerprint,
    ownerDomains: ownerDomainsFromAddress(research.emailAccountAddress),
    ownerCompanyNames: ownerCompanyNamesFromAccount({
      senderName: research.emailAccountSenderName,
      signatureCompany: research.emailAccountSignatureCompany,
    }),
  };
}
