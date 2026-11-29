import type {
  CachedSemanticAssessment,
  SemanticAssessment,
  SemanticResearchContext,
  SemanticSourceMessage,
} from './communication-history.semantic.types.js';

export const SEMANTIC_STORE = 'SEMANTIC_STORE';

export interface CommunicationSemanticStore {
  loadResearchContext(
    researchId: string,
  ): Promise<SemanticResearchContext | null>;

  loadMessages(
    messageIds: readonly string[],
  ): Promise<SemanticSourceMessage[]>;

  findAssessment(
    researchId: string,
    companyDomain: string,
  ): Promise<CachedSemanticAssessment | null>;

  saveAssessment(assessment: SemanticAssessment): Promise<void>;
}
