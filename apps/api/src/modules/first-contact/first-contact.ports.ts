/**
 * Narrow ports around the existing components.
 *
 * The execution core never opens a mailbox, composes vendor-specific messages or
 * calls a provider directly. Each port is implemented by a thin adapter over an
 * existing module and replaced by a deterministic fake in the focused tests.
 */

import type { CommunicationHistoryContract } from '../communication-history/communication-history.types.js';
import type { ComposedOutreachEmail } from '../outreach-email/outreach-email.types.js';

import type {
  DeliveryResult,
  EmailAccountSnapshot,
  MailboxCoverage,
  PolicyDecision,
  RecipientEvidence,
  RecipientPolicyEvidence,
  SemanticAssessmentView,
} from './first-contact.types.js';

export interface FirstContactMailboxPort {
  /** Fresh synchronization of every enabled account plus its coverage state. */
  syncMailboxes(): Promise<MailboxCoverage>;
  /**
   * Incremental cursor-based synchronization of the execution's own account,
   * used before an SMTP exchange to see newly received objections without a full
   * all-account import.
   */
  syncAccount(emailAccountId: string): Promise<MailboxCoverage>;
  /** Current synchronization state without starting a run; used for readiness. */
  getCoverage(): Promise<MailboxCoverage>;
}

export interface FirstContactHistoryPort {
  /** Synchronous rebuild of the derived counterpart index; fail closed. */
  rebuildIndex(): Promise<void>;
  /** One preloaded authoritative contract used by the eligibility batch. */
  getContract(researchId: string): Promise<CommunicationHistoryContract>;
  /** Authoritative message evidence for one company, independent of the index. */
  getRecipientEvidence(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
    /**
     * When set, messages created after this instant are also scanned directly,
     * so a message written after the last index refresh cannot be missed. The
     * scan is bounded by what actually changed since that instant.
     */
    readonly since?: Date;
  }): Promise<RecipientEvidence>;
  /**
   * Product ids of previous first-contact sends for the same company. The
   * caller compares them with the current research product. An empty list means
   * no known product identity, not "never contacted".
   */
  getPriorProducts(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
  }): Promise<readonly string[]>;
  /** Best-effort index refresh after a new local outbound message. */
  indexThread(emailAccountId: string, threadKey: string): Promise<void>;
  /** Sender address of each stored message, used to scope a detected opt-out. */
  getMessageSenders(
    messageIds: readonly string[],
  ): Promise<Map<string, string>>;
}

export interface FirstContactSemanticPort {
  assess(input: {
    readonly researchId: string;
    readonly companyDomain: string;
    /** Preloaded contract for the bulk batch; omitted for a reassessment. */
    readonly contract?: CommunicationHistoryContract;
  }): Promise<SemanticAssessmentView>;
}

export interface FirstContactDeliveryPort {
  send(input: {
    readonly researchId: string;
    readonly account: EmailAccountSnapshot;
    readonly message: ComposedOutreachEmail;
  }): Promise<DeliveryResult>;
}

export type SentCopyResult =
  | { readonly status: 'SAVED' }
  | { readonly status: 'DUPLICATE' }
  | {
      readonly status: 'FAILED';
      readonly failureCode:
        | 'SENT_FOLDER_NOT_FOUND'
        | 'IMAP_SEARCH_FAILED'
        | 'IMAP_APPEND_FAILED'
        | 'INVALID_CONFIGURATION'
        | 'CREDENTIAL_UNAVAILABLE'
        | 'CONNECTION_FAILED';
    };

/** Saves the exact accepted MIME bytes into the assigned account's Sent folder. */
export interface FirstContactSentCopyPort {
  append(input: {
    readonly emailAccountId: string;
    readonly rfcMessageId: string;
    readonly rawMessage: Uint8Array;
    readonly sentAt: Date;
  }): Promise<SentCopyResult>;
}

/**
 * Independent, fail-closed sending-policy gate. The production provider is
 * intentionally unconfigured until a jurisdiction-specific policy is approved;
 * tests inject an explicit allow decision.
 */
export interface FirstContactPolicyGate {
  isConfigured(): boolean;
  /**
   * Optional research-scoped configuration check. It keeps a demonstration-only
   * policy from making unrelated commercial research appear configured.
   */
  isConfiguredFor?(researchId: string): boolean;
  /** Version stored on a new execution; identifies the applicable policy. */
  version(): string;
  /**
   * Research-scoped version for a policy wrapper that serves more than one
   * research. The service prefers it over `version`.
   */
  versionFor?(researchId: string): string;
  /** Localized sender/transparency/opt-out block appended to every message. */
  messageFooter(): string | null;
  /**
   * Research- and jurisdiction-aware footer. A shared policy serving several
   * countries implements this so each recipient receives the correct localized
   * opt-out instruction; the send path prefers it over `messageFooter`. Passing
   * the research id also lets a research-scoped policy (for example the
   * demonstration) delegate unrelated research to the production policy.
   */
  messageFooterFor?(input: {
    readonly researchId: string;
    readonly targetCountry: string;
  }): string | null;
  assertLaunchAllowed(input: {
    readonly researchId: string;
    readonly targetCountry: string;
    readonly coverageAcknowledged: boolean;
  }): PolicyDecision;
  assertSendAllowed(input: {
    readonly researchId: string;
    readonly targetCountry: string;
    readonly recipient: RecipientPolicyEvidence;
  }): PolicyDecision;
}

export interface FirstContactMessageIds {
  /** Returns a canonical Message-ID without angle brackets. */
  create(senderAddress: string): string;
}

export interface FirstContactBodyCipher {
  encrypt(text: string): Uint8Array;
}
