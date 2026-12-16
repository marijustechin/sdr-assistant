import type { Prisma } from '../../generated/prisma/client.js';

export type ResearchClassification =
  | 'EXACT_PRODUCT'
  | 'PRODUCT_CATEGORY'
  | 'UNKNOWN'
  | string;

export type CommercialStatus = 'QUALIFIED' | 'NOT_QUALIFIED' | 'UNVERIFIED';
export type ContactStatus =
  | 'VERIFIED_CONTACT'
  | 'NO_VERIFIED_CONTACT'
  | 'NOT_EVALUATED';
export type OperationalStatus =
  | 'COMPLETED'
  | 'TECHNICAL_FAILURE'
  | 'SKIPPED';

export type CommercialFit = 'fit' | 'uncertain' | 'mismatch';

export type ContactKind =
  | 'general'
  | 'sales'
  | 'purchasing'
  | 'management'
  | 'other';

export type ContactSourceType = 'first-party' | 'directory';

export type SourceCompany = {
  readonly sourceIndex: number;
  readonly key: string;
  readonly name: string;
  readonly website: string | null;
  readonly domain: string;
  readonly country: string | null;
  readonly researchClassification: ResearchClassification;
  readonly evidenceUrls: readonly string[];
  readonly researchNote: string | null;
  readonly profileHash: string;
};

export type ResearchSource = {
  readonly researchId: string;
  readonly productName: string;
  readonly productDescription: string;
  readonly commercialContext: string;
  readonly targetCountry: string;
  readonly summary: string;
  readonly companies: readonly SourceCompany[];
  readonly resultSchemaVersion: number;
  readonly inputFingerprint: string;
  /** Domains of the assigned sender mailbox; never a hardcoded company list. */
  readonly ownerDomains: readonly string[];
  /** Optional company names from the assigned account signature. */
  readonly ownerCompanyNames: readonly string[];
};

export type ContactPage = {
  readonly url: string;
  readonly title: string | null;
  readonly markdown: string;
  readonly links: readonly string[];
};

export type LlmContact = {
  readonly email: string;
  readonly kind: ContactKind;
  readonly person: string | null;
  readonly role: string | null;
  readonly sourceUrl: string;
  readonly quote: string;
  readonly belongsToCompany: 'yes' | 'uncertain' | 'no';
  readonly sourceType: ContactSourceType;
};

export type LlmAnswer = {
  readonly commercialFit: CommercialFit;
  readonly commercialReason: string | null;
  readonly contacts: readonly LlmContact[];
};

export type ValidatedContact = {
  readonly email: string;
  readonly kind: ContactKind;
  readonly person: string | null;
  readonly role: string | null;
  readonly sourceUrl: string;
  readonly quote: string;
  readonly sourceType: ContactSourceType;
  readonly belongsToCompany: 'yes' | 'uncertain' | 'no';
  readonly confirmed: boolean;
};

export type ContactEmailRecord = {
  readonly value: string;
  readonly ownership: 'usable' | 'uncertain';
  readonly sources: ReadonlyArray<{
    readonly origin: 'firecrawl' | 'exa';
    readonly method: 'page' | 'search';
    readonly sourceUrl: string | null;
    readonly quote: string | null;
  }>;
  readonly employeeName: string | null;
  readonly employeePosition: string | null;
  readonly employeeAssociation: null;
  readonly kind: ContactKind;
  readonly sourceType: ContactSourceType;
  readonly belongsToCompany: 'yes' | 'uncertain' | 'no';
  readonly confirmed: boolean;
  readonly quote: string;
};

export type ContactEvidence = {
  readonly origin: 'firecrawl' | 'exa';
  readonly method: 'page' | 'search';
  readonly sourceUrl: string;
};

export type CompanyRunResult = {
  readonly company: SourceCompany;
  readonly commercialFit: CommercialFit;
  readonly commercialReason: string | null;
  readonly contacts: readonly ValidatedContact[];
  readonly technicalFailure: boolean;
  readonly error: string | null;
  readonly pages: ReadonlyArray<{
    readonly url: string;
    readonly title: string | null;
    readonly markdownChars: number;
  }>;
  readonly homepage: {
    readonly url: string;
    readonly status: number | null;
    readonly error: string | null;
  } | null;
  readonly exaQueries: ReadonlyArray<{
    readonly query: string;
    readonly results: ReadonlyArray<{
      readonly url: string;
      readonly title: string | null;
    }>;
  }>;
  readonly evidenceSources: readonly ContactEvidence[];
  readonly usage: ContactDiscoveryUsage;
};

export type ContactDiscoveryUsage = {
  fetches: number;
  searches: number;
  llmCalls: number;
  promptTokens: number;
  completionTokens: number;
  contactsExtracted: number;
  contactsConfirmed: number;
  contactsUnconfirmed: number;
  technicalFailures: number;
  firecrawlRequests: number;
  firecrawlRateLimitResponses: number;
  firecrawlRetries: number;
  firecrawlWaitMs: number;
  firecrawlRecoveredRequests: number;
  firecrawlRateLimitFailures: number;
  firecrawlAuthenticationFailures: number;
  firecrawlCreditFailures: number;
  firecrawlTimeoutFailures: number;
  firecrawlNetworkFailures: number;
  firecrawlPermanentFailures: number;
  firecrawlValidationFailures: number;
  firecrawlCooldownUntil: number;
};

export function emptyUsage(): ContactDiscoveryUsage {
  return {
    fetches: 0,
    searches: 0,
    llmCalls: 0,
    promptTokens: 0,
    completionTokens: 0,
    contactsExtracted: 0,
    contactsConfirmed: 0,
    contactsUnconfirmed: 0,
    technicalFailures: 0,
    firecrawlRequests: 0,
    firecrawlRateLimitResponses: 0,
    firecrawlRetries: 0,
    firecrawlWaitMs: 0,
    firecrawlRecoveredRequests: 0,
    firecrawlRateLimitFailures: 0,
    firecrawlAuthenticationFailures: 0,
    firecrawlCreditFailures: 0,
    firecrawlTimeoutFailures: 0,
    firecrawlNetworkFailures: 0,
    firecrawlPermanentFailures: 0,
    firecrawlValidationFailures: 0,
    firecrawlCooldownUntil: 0,
  };
}

export function addUsage(
  target: ContactDiscoveryUsage,
  source: ContactDiscoveryUsage,
): void {
  target.fetches += source.fetches;
  target.searches += source.searches;
  target.llmCalls += source.llmCalls;
  target.promptTokens += source.promptTokens;
  target.completionTokens += source.completionTokens;
  target.contactsExtracted += source.contactsExtracted;
  target.contactsConfirmed += source.contactsConfirmed;
  target.contactsUnconfirmed += source.contactsUnconfirmed;
  target.technicalFailures += source.technicalFailures;
  target.firecrawlRequests += source.firecrawlRequests;
  target.firecrawlRateLimitResponses += source.firecrawlRateLimitResponses;
  target.firecrawlRetries += source.firecrawlRetries;
  target.firecrawlWaitMs += source.firecrawlWaitMs;
  target.firecrawlRecoveredRequests += source.firecrawlRecoveredRequests;
  target.firecrawlRateLimitFailures += source.firecrawlRateLimitFailures;
  target.firecrawlAuthenticationFailures +=
    source.firecrawlAuthenticationFailures;
  target.firecrawlCreditFailures += source.firecrawlCreditFailures;
  target.firecrawlTimeoutFailures += source.firecrawlTimeoutFailures;
  target.firecrawlNetworkFailures += source.firecrawlNetworkFailures;
  target.firecrawlPermanentFailures += source.firecrawlPermanentFailures;
  target.firecrawlValidationFailures += source.firecrawlValidationFailures;
  target.firecrawlCooldownUntil = Math.max(
    target.firecrawlCooldownUntil,
    source.firecrawlCooldownUntil,
  );
}

export type ContactDiscoveryValidation = {
  readonly contractVersion: number;
  readonly confirmedCount: number;
  readonly unconfirmedCount: number;
  readonly maxContacts: number;
  readonly researchClassification: ResearchClassification;
  readonly commercialFit: CommercialFit;
};

export type ContactDiscoveryMetadata = {
  readonly algorithmVersion: string;
  readonly policyVersion: string;
  readonly promptVersion: string;
  readonly model: string;
  readonly startedAt: string;
  readonly completedAt: string;
  readonly durationMs: number;
  readonly fetches: number;
  readonly searches: number;
  readonly llmCalls: number;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly retries: number;
  readonly limited: boolean;
  readonly technicalFailure: boolean;
  readonly error: string | null;
  readonly researchClassification: ResearchClassification;
  readonly commercialFit: CommercialFit;
  readonly commercialReason: string | null;
  readonly providerDiagnostics: {
    readonly firecrawlRequests: number;
    readonly firecrawlRateLimitResponses: number;
    readonly firecrawlRetries: number;
    readonly firecrawlWaitMs: number;
    readonly firecrawlRecoveredRequests: number;
    readonly firecrawlRateLimitFailures: number;
    readonly firecrawlAuthenticationFailures: number;
    readonly firecrawlCreditFailures: number;
    readonly firecrawlTimeoutFailures: number;
    readonly firecrawlNetworkFailures: number;
    readonly firecrawlPermanentFailures: number;
    readonly firecrawlValidationFailures: number;
    readonly technicalFailure: boolean;
  };
  readonly contactDiscovery: {
    readonly domain: string;
    readonly companyName: string;
    readonly emails: readonly ContactEmailRecord[];
    readonly phones: readonly never[];
    readonly addresses: readonly never[];
    readonly registrationIdentifiers: readonly never[];
    readonly retained: boolean;
    readonly exclusionReason: string | null;
    readonly validation: ContactDiscoveryValidation;
    readonly communicationBlockers: readonly string[];
    readonly diagnostics: {
      readonly homepage: {
        readonly url: string | null;
        readonly status: number | null;
        readonly error: string | null;
      };
      readonly pages: ReadonlyArray<{
        readonly url: string;
        readonly title: string | null;
        readonly markdownChars: number;
      }>;
      readonly exaQueries: ReadonlyArray<{
        readonly query: string;
        readonly results: ReadonlyArray<{
          readonly url: string;
          readonly title: string | null;
        }>;
      }>;
    };
  };
};

export type ContactDiscoveryRunRecord = {
  readonly id: string;
  readonly researchId: string;
  readonly status: string;
  readonly trigger: string;
  readonly targetCountry: string;
  readonly qualificationVersion: string;
  readonly policyVersion: string;
  readonly promptVersion: string | null;
  readonly inputFingerprint: string;
  readonly sourceResultSchemaVersion: number | null;
  readonly companyCount: number;
  readonly processedCount: number;
  readonly acceptedCount: number;
  readonly excludedCount: number;
  readonly technicalFailureCount: number;
  readonly usage: Record<string, number>;
  readonly startKey: string | null;
  readonly startedAt: Date | null;
  readonly executionLeaseUntil: Date | null;
  readonly completedAt: Date | null;
  readonly publishedAt: Date | null;
  readonly supersededAt: Date | null;
  readonly error: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type ContactDiscoveryResultRecord = {
  readonly id: string;
  readonly runId: string;
  readonly sourceCompanyIndex: number;
  readonly sourceCompanyKey: string;
  readonly domain: string;
  readonly companyName: string | null;
  readonly legalName: string | null;
  readonly country: string | null;
  readonly profileHash: string;
  readonly decision: 'ACCEPTED' | 'EXCLUDED';
  readonly primaryExclusionReason: string | null;
  readonly exclusionReasons: readonly string[];
  readonly technicalFailure: boolean;
  readonly checks: Prisma.JsonValue;
  readonly contacts: {
    readonly emails: readonly ContactEmailRecord[];
    readonly phones: readonly never[];
  };
  readonly evidenceSources: readonly ContactEvidence[];
  readonly metadata: ContactDiscoveryMetadata;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type SaveResultInput = {
  readonly runId: string;
  readonly sourceCompanyIndex: number;
  readonly sourceCompanyKey: string;
  readonly domain: string;
  readonly companyName: string | null;
  readonly legalName: string | null;
  readonly country: string | null;
  readonly profileHash: string;
  readonly decision: 'ACCEPTED' | 'EXCLUDED';
  readonly primaryExclusionReason: string | null;
  readonly exclusionReasons: readonly string[];
  readonly technicalFailure: boolean;
  readonly checks: Prisma.InputJsonValue;
  readonly contacts: ContactDiscoveryResultRecord['contacts'];
  readonly evidenceSources: readonly ContactEvidence[];
  readonly metadata: ContactDiscoveryMetadata;
};

export type ResearchRecord = {
  readonly id: string;
  readonly status: string;
  readonly country: string;
  readonly result: unknown;
  readonly productName: string;
  readonly productDescription: string;
  readonly commercialContext: string;
  readonly productCommercialContext: string;
  readonly emailAccountAddress: string | null;
  readonly emailAccountSenderName: string | null;
  readonly emailAccountSignatureCompany: string | null;
};
