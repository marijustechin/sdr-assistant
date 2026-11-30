import { Injectable } from '@nestjs/common';

import { CommunicationHistorySemanticService } from '../communication-history/communication-history.semantic.service.js';
import type { CommunicationHistoryContract } from '../communication-history/communication-history.types.js';

import type { FirstContactSemanticPort } from './first-contact.ports.js';
import type { SemanticAssessmentView } from './first-contact.types.js';

/** Adapter over the accepted semantic previous-contact classifier. */
@Injectable()
export class FirstContactSemanticAdapter implements FirstContactSemanticPort {
  constructor(
    private readonly semantic: CommunicationHistorySemanticService,
  ) {}

  async assess(input: {
    readonly researchId: string;
    readonly companyDomain: string;
    readonly contract?: CommunicationHistoryContract;
  }): Promise<SemanticAssessmentView> {
    const assessment = await this.semantic.assessPreviousContact(input);

    return {
      decision: assessment.decision,
      optOut: assessment.optOut.detected,
      optOutCheckComplete: assessment.optOut.checkComplete,
      optOutMessageIds: assessment.optOut.messageIds,
      evidenceMessageIds: assessment.evidence.map((item) => item.messageId),
      historyComplete: assessment.history.complete,
      invalidCode:
        assessment.decision === 'INVALID'
          ? (assessment.diagnostics[0]?.code ?? null)
          : null,
    };
  }
}
