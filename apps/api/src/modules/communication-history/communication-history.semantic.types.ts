/** Versioned semantic previous-contact contract. */

export const SEMANTIC_MODEL = 'deepseek-flash';
export const SEMANTIC_PROVIDER = 'deepseek';
export const SEMANTIC_PROMPT_VERSION = 'previous-contact-semantic-v1';
export const SEMANTIC_CONTRACT_VERSION = 'message-assessments-v1';

export type SemanticDecision =
  | 'NO_EVIDENCE'
  | 'SAME_SUBJECT'
  | 'SIMILAR_SUBJECT'
  | 'DIFFERENT_SUBJECT'
  | 'UNCERTAIN'
  | 'INVALID';

export type SemanticMessageClassification =
  | 'SAME_SUBJECT'
  | 'SIMILAR_SUBJECT'
  | 'DIFFERENT_SUBJECT'
  | 'UNCERTAIN';

export type SemanticSourceParticipant = {
  readonly name: string | null;
  readonly address: string;
};

export type SemanticSourceMessage = {
  readonly id: string;
  readonly direction: 'INBOUND' | 'OUTBOUND';
  readonly subject: string;
  readonly bodyStatus: string;
  readonly bodyTruncated: boolean;
  readonly bodyCiphertext: Uint8Array | null;
  readonly fromName: string | null;
  readonly fromAddress: string;
  readonly to: readonly SemanticSourceParticipant[];
  readonly cc: readonly SemanticSourceParticipant[];
  readonly sentAt: Date | null;
  readonly receivedAt: Date | null;
};

export type SemanticResearchContext = {
  readonly researchId: string;
  readonly productName: string;
  readonly productDescription: string;
  readonly market: string;
  readonly currentOfferSubject: string | null;
  readonly currentOfferBody: string | null;
  readonly companies: readonly {
    readonly domain: string;
    readonly companyName: string;
    readonly primaryEmail: string;
    readonly alternativeEmails: readonly string[];
  }[];
  readonly accounts: readonly {
    readonly name: string;
    readonly senderName: string;
    readonly emailAddress: string;
  }[];
};

export type SemanticEvidence = {
  readonly messageId: string;
  readonly classification: SemanticMessageClassification;
  readonly evidenceQuote: string | null;
  readonly reason: string;
};

export type SemanticDiagnostic = {
  readonly code: string;
  readonly message: string;
};

export type SemanticHistoryCoverage = {
  readonly messageCount: number;
  readonly firstMessageAt: string | null;
  readonly lastMessageAt: string | null;
  readonly accountCount: number;
  readonly complete: boolean;
  readonly truncated: boolean;
  readonly limitations: readonly string[];
};

export type SemanticOptOut = {
  readonly detected: boolean;
  readonly checkComplete: boolean;
  readonly messageIds: readonly string[];
  readonly reasonCodes: readonly string[];
};

export type SemanticAssessment = {
  readonly researchId: string;
  readonly companyDomain: string;
  readonly decision: SemanticDecision;
  /**
   * Only SAME/SIMILAR/UNCERTAIN/INVALID skip. DIFFERENT and NO_EVIDENCE never
   * constitute unconditional sending authorization.
   */
  readonly skipRecommendation: boolean;
  readonly requiresOtherSafeguards: boolean;
  readonly semanticEvaluated: boolean;
  readonly optOut: SemanticOptOut;
  readonly evidence: readonly SemanticEvidence[];
  readonly history: SemanticHistoryCoverage;
  readonly model: {
    readonly provider: typeof SEMANTIC_PROVIDER;
    readonly model: typeof SEMANTIC_MODEL;
    readonly promptVersion: string;
    readonly contractVersion: string;
  };
  readonly diagnostics: readonly SemanticDiagnostic[];
  readonly inputFingerprint: string;
  readonly cached: boolean;
  readonly evaluatedAt: string;
};

export type CachedSemanticAssessment = {
  readonly researchId: string;
  readonly companyDomain: string;
  readonly decision: SemanticDecision;
  readonly skipRecommendation: boolean;
  readonly requiresOtherSafeguards: boolean;
  readonly semanticEvaluated: boolean;
  readonly optOut: boolean;
  readonly evidence: readonly SemanticEvidence[];
  readonly history: SemanticHistoryCoverage;
  readonly diagnostics: readonly SemanticDiagnostic[];
  readonly inputFingerprint: string;
  readonly model: string;
  readonly promptVersion: string;
  readonly contractVersion: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};
