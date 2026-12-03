import { Injectable, ServiceUnavailableException } from '@nestjs/common';

import type { CreateResearchDto } from './dto/create-research.dto.js';

@Injectable()
export class ResearchService {
  /**
   * Research is deliberately not implemented while the methodology is being
   * validated (docs/RESEARCH-METHODOLOGY.md). The endpoint says so instead of
   * simulating a successful job: a fake job id would make the UI poll a run
   * that does not exist.
   */
  async start(_dto: CreateResearchDto): Promise<never> {
    throw new ServiceUnavailableException(
      'Research is temporarily unavailable: the research methodology is being validated. No research run was started.',
    );
  }
}
