import type { Prisma } from '../../generated/prisma/client.js';
import {
  CONTACT_DISCOVERY_V3_CONTRACT_VERSION,
  CONTACT_DISCOVERY_V3_POLICY_VERSION,
  CONTACT_DISCOVERY_V3_PROMPT_VERSION,
  CONTACT_DISCOVERY_V3_VERSION,
  isCommunicationValidatedVersion,
} from './contact-discovery.constants.js';
import type {
  CompanyRunResult,
  ContactDiscoveryMetadata,
  ContactDiscoveryResultRecord,
  ContactEmailRecord,
  ResearchSource,
  SaveResultInput,
  SourceCompany,
  ValidatedContact,
} from './contact-discovery.types.js';
import { isOwnCompany } from './contact-discovery.owner.js';
import type {
  CommercialStatus,
  ContactStatus,
  OperationalStatus,
} from './contact-discovery.types.js';

const MAX_CONTACTS = 3;

function isTrustedClassification(
  classification: SourceCompany['researchClassification'],
): boolean {
  return (
    classification === 'EXACT_PRODUCT' ||
    classification === 'PRODUCT_CATEGORY'
  );
}

function contactBlockers(
  decision: 'ACCEPTED' | 'EXCLUDED',
  reason: string | null,
  confirmedCount: number,
  technicalFailure: boolean,
): string[] {
  if (reason === 'OWN_COMPANY') return ['OWN_COMPANY'];

  const blockers: string[] = [];
  if (technicalFailure) blockers.push('CONTACT_DISCOVERY_TECHNICAL_FAILURE');
  if (decision === 'EXCLUDED') {
    blockers.push(reason === 'IRRELEVANT_BUSINESS'
      ? 'COMMERCIAL_NOT_QUALIFIED'
      : 'COMMERCIAL_UNVERIFIED');
  }
  if (confirmedCount === 0) blockers.push('NO_CONFIRMED_EMAIL');
  return [...new Set(blockers)];
}

function decide(
  result: CompanyRunResult,
  source: ResearchSource,
): { decision: 'ACCEPTED' | 'EXCLUDED'; reason: string | null } {
  const classification = result.company.researchClassification;
  const trusted = isTrustedClassification(classification);

  if (
    isOwnCompany(
      result.company,
      source,
      result.contacts.map((contact) => contact.email),
    )
  ) {
    return { decision: 'EXCLUDED', reason: 'OWN_COMPANY' };
  }

  if (result.technicalFailure) {
    // A provider failure never turns an established commercial fit into a
    // commercial rejection. Only an unverified candidate stays unverified.
    return trusted
      ? { decision: 'ACCEPTED', reason: null }
      : { decision: 'EXCLUDED', reason: 'PROCESSING_FAILED' };
  }

  if (
    result.commercialFit === 'mismatch' &&
    result.commercialReason !== null &&
    result.commercialReason.trim().length > 0
  ) {
    // An UNKNOWN candidate can be a different same-name company. A website
    // mismatch is enough to keep it unsent, but not enough to assert that the
    // intended company is commercially irrelevant.
    return {
      decision: 'EXCLUDED',
      reason: trusted ? 'IRRELEVANT_BUSINESS' : 'INSUFFICIENT_EVIDENCE',
    };
  }

  if (!trusted && result.commercialFit !== 'fit') {
    return { decision: 'EXCLUDED', reason: 'INSUFFICIENT_EVIDENCE' };
  }

  return { decision: 'ACCEPTED', reason: null };
}

function toEmailRecord(contact: ValidatedContact): ContactEmailRecord {
  return {
    value: contact.email,
    ownership: contact.confirmed ? 'usable' : 'uncertain',
    sources: [
      {
        origin: contact.sourceType === 'first-party' ? 'firecrawl' : 'exa',
        method: 'page',
        sourceUrl: contact.sourceUrl,
        quote: contact.quote,
      },
    ],
    employeeName: contact.person,
    employeePosition: contact.role,
    employeeAssociation: null,
    kind: contact.kind,
    sourceType: contact.sourceType,
    belongsToCompany: contact.belongsToCompany,
    confirmed: contact.confirmed,
    quote: contact.quote,
  };
}

export function toSaveResultInput(input: {
  readonly runId: string;
  readonly source: ResearchSource;
  readonly result: CompanyRunResult;
  readonly startedAt: Date;
  readonly completedAt: Date;
}): SaveResultInput {
  const { runId, source, result, startedAt, completedAt } = input;
  const company = result.company;
  const decision = decide(result, source);
  const emails = result.contacts.map(toEmailRecord);
  const confirmedCount = emails.filter((email) => email.confirmed).length;
  const unconfirmedCount = emails.length - confirmedCount;
  const blockers = contactBlockers(
    decision.decision,
    decision.reason,
    confirmedCount,
    result.technicalFailure,
  );
  const homepage = result.homepage;

  const metadata: ContactDiscoveryMetadata = {
    algorithmVersion: CONTACT_DISCOVERY_V3_VERSION,
    policyVersion: CONTACT_DISCOVERY_V3_POLICY_VERSION,
    promptVersion: CONTACT_DISCOVERY_V3_PROMPT_VERSION,
    model: 'deepseek-flash',
    startedAt: startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
    fetches: result.usage.fetches,
    searches: result.usage.searches,
    llmCalls: result.usage.llmCalls,
    promptTokens: result.usage.promptTokens,
    completionTokens: result.usage.completionTokens,
    retries: result.usage.firecrawlRetries,
    limited: false,
    technicalFailure: result.technicalFailure,
    error: result.error,
    researchClassification: company.researchClassification,
    commercialFit: result.commercialFit,
    commercialReason: result.commercialReason,
    providerDiagnostics: {
      firecrawlRequests: result.usage.firecrawlRequests,
      firecrawlRateLimitResponses: result.usage.firecrawlRateLimitResponses,
      firecrawlRetries: result.usage.firecrawlRetries,
      firecrawlWaitMs: result.usage.firecrawlWaitMs,
      firecrawlRecoveredRequests: result.usage.firecrawlRecoveredRequests,
      firecrawlRateLimitFailures: result.usage.firecrawlRateLimitFailures,
      firecrawlAuthenticationFailures:
        result.usage.firecrawlAuthenticationFailures,
      firecrawlCreditFailures: result.usage.firecrawlCreditFailures,
      firecrawlTimeoutFailures: result.usage.firecrawlTimeoutFailures,
      firecrawlNetworkFailures: result.usage.firecrawlNetworkFailures,
      firecrawlPermanentFailures: result.usage.firecrawlPermanentFailures,
      firecrawlValidationFailures: result.usage.firecrawlValidationFailures,
      technicalFailure: result.technicalFailure,
    },
    contactDiscovery: {
      domain: company.domain,
      companyName: company.name,
      emails,
      phones: [],
      addresses: [],
      registrationIdentifiers: [],
      retained: decision.decision === 'ACCEPTED',
      exclusionReason: decision.reason,
      validation: {
        contractVersion: CONTACT_DISCOVERY_V3_CONTRACT_VERSION,
        confirmedCount,
        unconfirmedCount,
        maxContacts: MAX_CONTACTS,
        researchClassification: company.researchClassification,
        commercialFit: result.commercialFit,
      },
      communicationBlockers: blockers,
      diagnostics: {
        homepage:
          homepage === null
            ? { url: null, status: null, error: null }
            : {
                url: homepage.url,
                status: homepage.status,
                error: homepage.error,
              },
        pages: result.pages,
        exaQueries: result.exaQueries,
      },
    },
  };

  return {
    runId,
    sourceCompanyIndex: company.sourceIndex,
    sourceCompanyKey: company.key,
    domain: company.domain,
    companyName: company.name,
    legalName: null,
    country: company.country,
    profileHash: company.profileHash,
    decision: decision.decision,
    primaryExclusionReason: decision.reason,
    exclusionReasons: decision.reason === null ? [] : [decision.reason],
    technicalFailure: result.technicalFailure,
    checks: {
      commercial: {
        status: decision.decision === 'ACCEPTED' ? 'PASS' : 'FAIL',
        reason: decision.reason,
        detail: result.commercialReason,
        technicalFailure: result.technicalFailure,
      },
      contacts: {
        status: confirmedCount > 0 ? 'PASS' : 'UNKNOWN',
        reason: confirmedCount > 0 ? null : 'NO_CONFIRMED_EMAIL',
        detail: `${confirmedCount} confirmed, ${unconfirmedCount} unconfirmed`,
        technicalFailure: result.technicalFailure,
      },
    } as Prisma.InputJsonValue,
    contacts: {
      emails,
      phones: [],
    },
    evidenceSources: result.evidenceSources,
    metadata,
  };
}

export type ContactDiscoveryStatusView = {
  readonly commercialStatus: CommercialStatus;
  readonly contactStatus: ContactStatus;
  readonly operationalStatus: OperationalStatus;
  readonly communicationReady: boolean;
  readonly communicationBlockers: string[];
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function usableEmailCount(record: ContactDiscoveryResultRecord): number {
  const contact = asRecord(record.metadata.contactDiscovery);
  const emails = Array.isArray(contact?.emails) ? contact.emails : [];
  return emails.filter(
    (email) =>
      typeof email === 'object' &&
      email !== null &&
      (email as { ownership?: unknown }).ownership === 'usable',
  ).length;
}

function storedBlockers(record: ContactDiscoveryResultRecord): string[] {
  const contact = asRecord(record.metadata.contactDiscovery);
  const values = Array.isArray(contact?.communicationBlockers)
    ? contact.communicationBlockers
    : [];
  return values.filter((value): value is string => typeof value === 'string');
}

/**
 * Derives the three independent axes and, importantly, keeps every historical
 * non-V3 run readable but never send-eligible.
 */
export function deriveContactDiscoveryStatus(
  record: ContactDiscoveryResultRecord,
  validatedVersion: boolean,
): ContactDiscoveryStatusView {
  const usable = usableEmailCount(record);
  const technical = record.technicalFailure;
  const reason = record.primaryExclusionReason;
  const stored = storedBlockers(record);

  if (!validatedVersion) {
    const commercial: CommercialStatus =
      record.decision === 'ACCEPTED' ? 'QUALIFIED' : 'NOT_QUALIFIED';
    const contact: ContactStatus =
      commercial === 'QUALIFIED' && usable > 0
        ? 'VERIFIED_CONTACT'
        : 'NOT_EVALUATED';

    return {
      commercialStatus: commercial,
      contactStatus: contact,
      operationalStatus: technical ? 'TECHNICAL_FAILURE' : 'COMPLETED',
      communicationReady: false,
      communicationBlockers:
        stored.length > 0
          ? stored
          : ['SOURCE_VERSION_NOT_VALIDATED'],
    };
  }

  const commercial: CommercialStatus =
    record.decision === 'ACCEPTED'
      ? 'QUALIFIED'
      : reason === 'INSUFFICIENT_EVIDENCE' || reason === 'PROCESSING_FAILED'
        ? 'UNVERIFIED'
        : 'NOT_QUALIFIED';

  const contact: ContactStatus =
    commercial !== 'QUALIFIED'
      ? 'NOT_EVALUATED'
      : technical
        ? 'NOT_EVALUATED'
        : usable > 0
          ? 'VERIFIED_CONTACT'
          : 'NO_VERIFIED_CONTACT';

  const operational: OperationalStatus = technical
    ? 'TECHNICAL_FAILURE'
    : reason === 'INSUFFICIENT_EVIDENCE'
      ? 'SKIPPED'
      : 'COMPLETED';

  return {
    commercialStatus: commercial,
    contactStatus: contact,
    operationalStatus: operational,
    communicationReady: contact === 'VERIFIED_CONTACT',
    communicationBlockers:
      stored.length > 0
        ? stored
        : contact === 'VERIFIED_CONTACT'
          ? []
          : [technical ? 'CONTACT_DISCOVERY_FAILED' : 'NO_CONFIRMED_EMAIL'],
  };
}

export function isContactDiscoveryValidatedVersion(
  version: string | null,
): boolean {
  return isCommunicationValidatedVersion(version);
}
