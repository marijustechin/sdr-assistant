/** Public vocabulary for the derived communication-history index and contract. */

export type CommunicationHistoryDirection = 'INBOUND' | 'OUTBOUND';

export type CommunicationHistoryParticipant = {
  readonly name: string | null;
  readonly address: string;
};

/** One authoritative message as needed to build or query the derived index. */
export type CommunicationHistoryMessage = {
  readonly id: string;
  readonly emailAccountId: string;
  readonly threadKey: string;
  readonly direction: CommunicationHistoryDirection;
  readonly fromAddress: string;
  readonly to: readonly CommunicationHistoryParticipant[];
  readonly cc: readonly CommunicationHistoryParticipant[];
  readonly sentAt: Date | null;
  readonly receivedAt: Date | null;
  readonly createdAt: Date;
};

export type CommunicationHistoryAccount = {
  readonly id: string;
  readonly emailAddress: string;
};

/** One normalized counterparty in one conversation thread. */
export type CommunicationThreadCounterparty = {
  readonly emailAccountId: string;
  readonly threadKey: string;
  readonly address: string;
  readonly domain: string;
  readonly outboundCount: number;
  readonly inboundCount: number;
  readonly firstSeenAt: Date;
  readonly lastSeenAt: Date;
};

export type CommunicationHistoryResearchCompany = {
  readonly id: string;
  readonly domain: string;
  readonly companyName: string;
  readonly primaryEmail: string;
  readonly alternativeEmails: readonly string[];
};

export type CommunicationHistoryResearch = {
  readonly id: string;
  readonly companies: readonly CommunicationHistoryResearchCompany[];
};

export type CommunicationHistoryEvidence =
  | 'OUTBOUND_EXACT_PRIMARY'
  | 'OUTBOUND_EXACT_ALTERNATIVE'
  | 'OUTBOUND_COMPANY_DOMAIN'
  | 'INBOUND_EXACT_PRIMARY'
  | 'INBOUND_EXACT_ALTERNATIVE'
  | 'INBOUND_COMPANY_DOMAIN'
  | 'THREAD_FALLBACK';

export type CommunicationMessageLink = {
  readonly messageId: string;
  readonly threadKey: string;
  readonly direction: CommunicationHistoryDirection;
  readonly evidence: CommunicationHistoryEvidence;
  readonly via: 'DIRECT' | 'THREAD';
  /** Thread-only association never asserts that the sender is an employee. */
  readonly affiliationInferred: false;
  /** The thread itself contains more than one company. */
  readonly threadAmbiguous: boolean;
};

export type CommunicationThreadLink = {
  readonly threadKey: string;
  readonly messageCount: number;
  readonly outboundCount: number;
  readonly inboundCount: number;
  readonly companies: readonly string[];
  readonly ambiguous: boolean;
  readonly firstMessageAt: string | null;
  readonly lastMessageAt: string | null;
};

export type AmbiguousAssociation = {
  readonly kind:
    | 'MULTI_COMPANY_THREAD'
    | 'MULTIPLE_DIRECT_COMPANIES'
    | 'DIRECT_THREAD_CONFLICT';
  readonly threadKey: string;
  readonly messageId: string | null;
  readonly companies: readonly string[];
};

export type PreviousContactCompany = {
  readonly company: {
    readonly id: string;
    readonly domain: string;
    readonly name: string;
  };
  readonly previousOutbound: {
    readonly identified: boolean;
    readonly messages: readonly CommunicationMessageLink[];
    readonly threads: readonly CommunicationThreadLink[];
  };
  readonly associatedInbound: {
    readonly identified: boolean;
    readonly messages: readonly CommunicationMessageLink[];
    readonly threads: readonly CommunicationThreadLink[];
    /** These are raw associated replies, not proven commercial responses. */
    readonly classification: 'ASSOCIATED_RAW_INBOUND';
    readonly affiliationInferred: false;
  };
  readonly ambiguous: boolean;
  /** No evidence is not proof that the company was never contacted. */
  readonly noIdentifiedContact: boolean;
};

export type CommunicationHistoryCoverage = {
  readonly messageCount: number;
  readonly threadCount: number;
  readonly accountCount: number;
  readonly outboundCount: number;
  readonly inboundCount: number;
  readonly firstMessageAt: string | null;
  readonly lastMessageAt: string | null;
  readonly rawInboundCount: number;
  readonly associatedRawInboundCount: number;
  readonly unresolvedRawInboundCount: number;
  /** Associated replies that also sit in an ambiguous thread/message. */
  readonly ambiguousInboundCount: number;
  readonly commercialResponseClassification: 'NOT_CLASSIFIED';
  readonly commercialResponseCount: null;
  readonly limitations: readonly string[];
  readonly absenceIsNotProof: true;
};

export type CommunicationHistoryContract = {
  readonly researchId: string;
  readonly coverage: CommunicationHistoryCoverage;
  readonly companies: readonly PreviousContactCompany[];
  readonly identifiedOutboundCompanyCount: number;
  /** Raw direct/thread association count; includes replies in ambiguous threads. */
  readonly associatedInboundCompanyCount: number;
  /** Companies with at least one reply outside an ambiguous thread. */
  readonly unambiguousAssociatedInboundCompanyCount: number;
  readonly noIdentifiedContactCompanyCount: number;
  readonly ambiguousAssociationCount: number;
  readonly ambiguousMessageCount: number;
  readonly ambiguousThreadCount: number;
  readonly ambiguousCompanyCount: number;
  readonly ambiguousAssociations: readonly AmbiguousAssociation[];
  readonly absenceIsNotProof: true;
};
