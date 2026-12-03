import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { ResearchService } from '../src/modules/research/research.service.js';

/** The stub must fail loudly instead of pretending a run started. */
describe('ResearchService while the methodology is being validated', () => {
  it('rejects start() with HTTP 503', async () => {
    const service = new ResearchService();

    let error: unknown;

    try {
      await service.start({} as never);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getStatus()).toBe(503);
    expect((error as ServiceUnavailableException).message).toContain(
      'Research is temporarily unavailable',
    );
  });
});
