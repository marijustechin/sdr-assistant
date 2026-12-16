/**
 * Shared vocabulary of the durable first-contact execution core.
 *
 * The module owns the irreversible sending decision, but it does not own email
 * composition, mailbox acquisition, history derivation or the semantic
 * classifier: those are existing components reached through narrow ports. All
 * types here are plain data so the core can be exercised with an in-memory
 * persistence stand-in, fake mailbox synchronization, fake semantic responses,
 * a fake SMTP sender and a controlled clock.
 */

import type { CommunicationHistoryContract } from '../communication-history/communication-history.types.js';
import type { CommunicationReplyView } from '../communication-history/communication-reply.types.js';

export type FirstContactStatus =
  | 'SCHEDULED'
  | 'PREFLIGHT'
  | 'RUNNING'
  | 'PAUSED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FAILED';

export type FirstContactStartMode = 'NOW' | 'SCHEDULED';

export type RecipientStatus =
  | 'PREPARED'
  | 'ELIGIBLE'
  | 'SENDING'
  | 'SENT'
  | 'SKIPPED'
  | 'FAILED'
  | 'UNCERTAIN';

/** The persisted queue's contact-ownership category. */
export type RecipientSelectionReason =
  | 'SALES_DEPARTMENT'
  | 'GENERAL_MAILBOX'
  | 'INDIVIDUAL_CONTACT';

export type QualificationDecision = 'ACCEPTED' | 'EXCLUDED';

export type RecipientProfileEmail = {
  readonly value: string;
  readonly label: string | null;
  readonly sourceUrl: string | null;
};

/** Commercial and website signals already retained in the Stage 04 profile. */
export type RecipientProfileCommercialEvidence = {
  readonly status: string | null;
  readonly offerCount: number;
  readonly sourceCount: number;
  readonly contactFormUrl: string | null;
  readonly phoneCount: number;
};

/**
 * The Stage 05 contact-discovery evidence that was persisted alongside the
 * published result. It is read-only evidence: registration identifiers,
 * addresses and telephone-country observations that were extracted from
 * published pages. It is not registry verification.
 */
export type RecipientStage05Evidence = {
  readonly companyName: string | null;
  readonly registrationIdentifiers: readonly string[];
  readonly addresses: readonly string[];
  readonly phoneCountries: readonly string[];
  readonly targetAddressEvidence: boolean;
  readonly targetTelephoneEvidence: boolean;
  readonly foreignTelephoneEvidence: boolean;
  readonly localPresence: boolean;
  readonly foreignPresence: boolean;
  readonly conflict: boolean;
  readonly addressCountry: string | null;
  readonly websiteStatus: string | null;
  readonly activityStatus: string | null;
};

/**
 * The Stage 04 company profile retained in `researches.result`. It is read-only
 * evidence; nothing is copied back into the frozen research pipeline.
 */
export type RecipientProfileEvidence = {
  readonly domain: string;
  readonly legalName: string | null;
  readonly code: string | null;
  readonly vat: string | null;
  readonly address: string | null;
  readonly city: string | null;
  readonly country: string | null;
  readonly emails: readonly RecipientProfileEmail[];
  /** Optional because legacy fixtures may predate this evidence. */
  readonly commercial?: RecipientProfileCommercialEvidence;
};

export type ProfileAssociation = 'MATCHED' | 'MISSING' | 'MISMATCH';

/**
 * The persisted profile evidence a jurisdiction policy may inspect. It contains
 * no discovered email body or raw research data, only fields already stored on
 * the prepared queue and its lead-qualification/Stage 04 profiles.
 */
export type RecipientPolicyEvidence = {
  readonly recipientId: string;
  readonly domain: string;
  readonly queuePrimaryEmail: string;
  readonly primaryEmail: string;
  readonly selectionReason: RecipientSelectionReason;
  readonly companyName: string | null;
  readonly legalName: string | null;
  readonly country: string | null;
  readonly qualificationDecision: QualificationDecision | null;
  readonly profileAssociation: ProfileAssociation;
  readonly profile: RecipientProfileEvidence | null;
  /** Optional because legacy fixtures and non-published runs may not have it. */
  readonly stage05?: RecipientStage05Evidence | null;
};

export type RecipientSkipReason =
  | 'SUPPRESSED'
  | 'OPTED_OUT'
  | 'PRIOR_INBOUND'
  | 'PREVIOUSLY_CONTACTED'
  | 'PREVIOUS_CONTACT_UNVERIFIABLE'
  | 'ADDRESS_INVALID'
  | 'DUPLICATE'
  | 'ACCOUNT_UNAVAILABLE'
  | 'POLICY_BLOCKED'
  | 'UNRESOLVED_ATTEMPT';

export type FirstContactDecision =
  | 'NO_EVIDENCE'
  | 'SAME_SUBJECT'
  | 'SIMILAR_SUBJECT'
  | 'DIFFERENT_SUBJECT'
  | 'SAME_PRODUCT'
  | 'DIFFERENT_PRODUCT'
  | 'UNCERTAIN'
  | 'INVALID'
  | 'INBOUND_ONLY'
  | 'SUPPRESSED';

/** How the known prior products compare with the current research product. */
export type PriorProductComparison = 'SAME' | 'DIFFERENT' | 'UNKNOWN';

export type SuppressionScope = 'EMAIL' | 'DOMAIN';

export type SuppressionReason = 'OPT_OUT' | 'MANUAL' | 'HARD_BOUNCE';

export type SendOutcome = 'SENT' | 'FAILED' | 'UNCERTAIN';

export type AttemptOutcome = 'SENDING' | SendOutcome;

export type ResearchStatusValue =
  | 'QUEUED'
  | 'RUNNING'
  | 'COMPLETED'
  | 'FAILED'
  | 'INTERRUPTED';

/** Material email-account fields the sender and fingerprint depend on. */
export type EmailAccountSnapshot = {
  readonly id: string;
  readonly name: string;
  readonly emailAddress: string;
  readonly senderName: string;
  readonly enabled: boolean;
  readonly smtpHost: string;
  readonly smtpPort: number;
  readonly smtpSecurity: 'TLS' | 'STARTTLS';
  readonly smtpUsername: string;
  readonly smtpPasswordEncrypted: string;
  readonly smtpVerificationStatus: 'NOT_TESTED' | 'VERIFIED' | 'FAILED';
  readonly signatureName: string | null;
  readonly signatureCompany: string | null;
  readonly signaturePhone: string | null;
  readonly signatureWebsite: string | null;
  readonly signatureWhatsapp: string | null;
  readonly signatureText: string | null;
};

/** Research-owned attachment metadata; bytes are loaded only for a send. */
export type AttachmentSnapshot = {
  readonly id: string;
  readonly filename: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
};

export type AttachmentContent = AttachmentSnapshot & {
  readonly content: Uint8Array;
};

export type ResearchCommunicationSettingsSnapshot = {
  readonly emailAccountId: string | null;
  readonly subject: string | null;
  readonly body: string | null;
  readonly queueSourceRunId: string | null;
};

export type ExecutionRecord = {
  readonly id: string;
  readonly researchId: string;
  readonly emailAccountId: string;
  readonly status: FirstContactStatus;
  readonly startMode: FirstContactStartMode;
  readonly scheduledAt: Date;
  readonly intervalMinutes: number;
  readonly policyVersion: string;
  readonly queueSourceRunId: string | null;
  readonly coverageSnapshot: unknown;
  readonly coverageAcknowledgedAt: Date | null;
  readonly inputFingerprint: string | null;
  readonly preflightCompletedAt: Date | null;
  readonly historyRefreshedAt: Date | null;
  readonly startedAt: Date | null;
  readonly lastProgressAt: Date | null;
  readonly nextSendAt: Date | null;
  readonly stoppedAt: Date | null;
  readonly completedAt: Date | null;
  readonly failureCode: string | null;
  readonly leaseToken: string | null;
  readonly leaseUntil: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type RecipientRecord = {
  readonly id: string;
  readonly researchId: string;
  readonly sourceRunId: string;
  readonly sourceCompanyIndex: number;
  readonly domain: string;
  readonly companyName: string | null;
  readonly primaryEmail: string;
  readonly queuePrimaryEmail: string;
  readonly alternativeEmails: readonly string[];
  readonly selectionReason: RecipientSelectionReason;
  readonly legalName: string | null;
  readonly country: string | null;
  readonly qualificationDecision: QualificationDecision | null;
  readonly profileAssociation: ProfileAssociation;
  readonly profile: RecipientProfileEvidence | null;
  /** Optional because legacy fixtures may predate this evidence. */
  readonly stage05?: RecipientStage05Evidence | null;
  readonly status: RecipientStatus;
  readonly decision: FirstContactDecision | null;
  readonly skipReason: RecipientSkipReason | null;
  readonly evidenceSignature: string | null;
  readonly evidenceMessageIds: readonly string[];
  readonly lastAttemptAt: Date | null;
  readonly attemptCount: number;
};

export type RecipientCounts = Record<RecipientStatus, number>;

export type AttemptRecord = {
  readonly id: string;
  readonly executionId: string;
  readonly recipientId: string;
  readonly emailAccountId: string;
  readonly recipientAddress: string;
  readonly recipientDomain: string;
  readonly rfcMessageId: string;
  readonly outcome: AttemptOutcome;
  readonly failureCode: string | null;
  readonly failureMessage: string | null;
  readonly attemptedAt: Date;
  readonly completedAt: Date | null;
  readonly createdAt: Date;
};

export type SuppressionRecord = {
  readonly id: string;
  readonly scope: SuppressionScope;
  readonly value: string;
  readonly reason: SuppressionReason;
  readonly note: string | null;
  readonly sourceMessageId: string | null;
  readonly createdAt: Date;
};

export type LaunchContext = {
  readonly research: {
    readonly id: string;
    readonly status: ResearchStatusValue;
    readonly country: string;
    readonly productId: string;
  };
  readonly settings: ResearchCommunicationSettingsSnapshot | null;
  readonly account: EmailAccountSnapshot | null;
  readonly attachments: readonly AttachmentSnapshot[];
  readonly recipientCount: number;
  /** Recipients that belong to the prepared queue's source Stage 05 run. */
  readonly queueRecipientCount: number;
  readonly latestPublishedRunId: string | null;
  readonly latestPublishedRunVersion: string | null;
  readonly latestContactDiscoveryRunId: string | null;
  readonly publishedContactDiscoveryTechnicalFailureCount: number;
  readonly queueSourceRunVersion: string | null;
  /** An in-flight Contact Discovery run may replace this queue. */
  readonly contactDiscoveryActiveRunId: string | null;
  readonly queueValidation: {
    readonly validated: boolean;
    readonly reason: string | null;
  };
  readonly execution: ExecutionRecord | null;
};

export type MailboxAccountCoverage = {
  readonly emailAccountId: string;
  readonly emailAddress: string;
  readonly enabled: boolean;
  readonly status: 'IDLE' | 'RUNNING' | 'FAILED' | 'NOT_SYNCED';
  readonly sentFolderFound: boolean;
  readonly sentInitialSyncCompleted: boolean;
  readonly lastSuccessAt: string | null;
  readonly failureCode: string | null;
};

export type MailboxCoverage = {
  readonly complete: boolean;
  readonly failureCode: string | null;
  readonly accounts: readonly MailboxAccountCoverage[];
};

export type RecipientEvidence = {
  /** Stable hash of the authoritative messages that involve this company. */
  readonly signature: string;
  readonly messageIds: readonly string[];
  readonly inboundCount: number;
  readonly outboundCount: number;
  /**
   * True when a relevant inbound body is missing, truncated or unreadable, so
   * an opt-out cannot be excluded for that company.
   */
  readonly inboundBodyIncomplete: boolean;
};

export type SemanticAssessmentView = {
  readonly decision: FirstContactDecision;
  readonly optOut: boolean;
  readonly optOutCheckComplete: boolean;
  readonly optOutMessageIds: readonly string[];
  readonly evidenceMessageIds: readonly string[];
  readonly historyComplete: boolean;
  readonly invalidCode: string | null;
};

export type PolicyDecision =
  | {
      readonly allowed: true;
      /** A policy-selected owned address; omitted when the queue address is used. */
      readonly recipientEmail?: string;
    }
  | { readonly allowed: false; readonly code: string; readonly message: string };

export type DeliveryResult = {
  readonly outcome: SendOutcome;
  readonly failureCode: string | null;
  readonly failureMessage: string | null;
};

export type OutboundMessageInput = {
  readonly emailAccountId: string;
  readonly rfcMessageId: string;
  readonly identityKey: string;
  readonly threadKey: string;
  readonly subject: string;
  readonly fromName: string | null;
  readonly fromAddress: string;
  readonly toAddress: string;
  readonly attachmentCount: number;
  readonly attachments: readonly {
    readonly filename: string;
    readonly mimeType: string;
    readonly sizeBytes: number;
  }[];
  readonly bodyCiphertext: Uint8Array;
  readonly bodyChars: number;
  readonly sentAt: Date;
};

export type CoverageSnapshot = {
  readonly capturedAt: string;
  readonly complete: boolean;
  readonly accounts: readonly MailboxAccountCoverage[];
  readonly messageCount: number | null;
  readonly threadCount: number | null;
  readonly outboundCount: number | null;
  readonly inboundCount: number | null;
  readonly firstMessageAt: string | null;
  readonly lastMessageAt: string | null;
  readonly limitations: readonly string[];
  readonly acknowledgedAt: string | null;
};

export type StartFirstContactInput = {
  readonly researchId: string;
  readonly mode: FirstContactStartMode;
  readonly scheduledAt: Date | null;
  readonly intervalMinutes: number;
  readonly acknowledgeCoverage: boolean;
};

export type FirstContactReadiness = {
  readonly researchCompleted: boolean;
  readonly publishedRunId: string | null;
  readonly recipientsPrepared: boolean;
  readonly recipientCount: number;
  readonly account: {
    readonly id: string;
    readonly name: string;
    readonly emailAddress: string;
    readonly enabled: boolean;
    readonly smtpVerificationStatus: 'NOT_TESTED' | 'VERIFIED' | 'FAILED';
  } | null;
  readonly initialEmailConfigured: boolean;
  readonly attachmentCount: number;
  readonly policyConfigured: boolean;
  readonly blockingReasons: readonly string[];
};

export type FirstContactStateView = {
  readonly execution: ExecutionRecord | null;
  readonly counts: RecipientCounts;
  readonly readiness: FirstContactReadiness;
  readonly suppressionCount: number;
  readonly coverage: MailboxCoverage | null;
  readonly replies: CommunicationReplyView;
};

/** One preloaded contract used by the whole eligibility batch. */
export type PreloadedHistory = CommunicationHistoryContract;
