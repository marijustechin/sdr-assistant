import { describe, expect, it, vi } from 'vitest';

import {
  ContactDiscoveryAutomationService,
  STAGE05_PENDING_STAGE,
} from '../../src/modules/contact-discovery/contact-discovery.automation.js';
import { CONTACT_DISCOVERY_V3_VERSION } from '../../src/modules/contact-discovery/contact-discovery.constants.js';
import type { ContactDiscoveryService } from '../../src/modules/contact-discovery/contact-discovery.service.js';
import type { PrismaService } from '../../src/modules/prisma/prisma.service.js';

type PendingResearch = { id: string; result: unknown };

function fakePrisma(input: {
  pending?: readonly PendingResearch[];
  activeRuns?: ReadonlyArray<{
    id: string;
    status: string;
    executionLeaseUntil: Date | null;
  }>;
}) {
  const updateMany = vi.fn(async () => ({ count: 1 }));
  return {
    prisma: {
      research: {
        findMany: vi.fn(async () => input.pending ?? []),
        updateMany,
      },
      leadQualificationRun: {
        findMany: vi.fn(async () => input.activeRuns ?? []),
      },
    },
    updateMany,
  };
}

function fakeRuntime(startResult: { id: string; status: string }) {
  const start = vi.fn(async () => startResult);
  const execute = vi.fn(async () => startResult);
  return {
    runtime: { start, execute } as unknown as ContactDiscoveryService,
    start,
    execute,
  };
}

describe('Contact Discovery V3 automatic launch', () => {
  it('starts one automatic run and clears the pending marker', async () => {
    const { prisma, updateMany } = fakePrisma({});
    const { runtime, start, execute } = fakeRuntime({
      id: 'run-1',
      status: 'QUEUED',
    });
    const automation = new ContactDiscoveryAutomationService(runtime, prisma as unknown as PrismaService);

    await automation.afterResearchCompleted('research-1');

    expect(start).toHaveBeenCalledWith('research-1', {
      trigger: 'AUTO',
      autoStart: false,
    });
    expect(execute).toHaveBeenCalledWith('run-1');
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 'research-1',
        status: 'COMPLETED',
        stage: STAGE05_PENDING_STAGE,
      },
      data: { stage: null },
    });
  });

  it('recovers only pending Research V2 results', async () => {
    const { prisma } = fakePrisma({
      pending: [
        {
          id: 'research-v2',
          result: { schemaVersion: 2, companies: [] },
        },
        {
          id: 'research-legacy',
          result: { schemaVersion: 1, companies: [] },
        },
        {
          id: 'research-broken',
          result: null,
        },
      ],
    });
    const { runtime, start } = fakeRuntime({
      id: 'run-1',
      status: 'COMPLETED',
    });
    const automation = new ContactDiscoveryAutomationService(runtime, prisma as unknown as PrismaService);

    await automation.recoverPendingResearches();

    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith('research-v2', {
      trigger: 'AUTO',
      autoStart: false,
    });
  });

  it('recovers only active V3 automatic runs', async () => {
    const { prisma } = fakePrisma({
      activeRuns: [
        { id: 'run-v3', status: 'INTERRUPTED', executionLeaseUntil: null },
      ],
    });
    const { runtime, execute } = fakeRuntime({
      id: 'run-v3',
      status: 'COMPLETED',
    });
    const automation = new ContactDiscoveryAutomationService(runtime, prisma as unknown as PrismaService);

    await automation.onModuleInit();
    await new Promise((resolve) => setTimeout(resolve, 0));
    automation.onModuleDestroy();

    expect(prisma.leadQualificationRun.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          qualificationVersion: CONTACT_DISCOVERY_V3_VERSION,
          status: { in: ['QUEUED', 'RUNNING', 'INTERRUPTED'] },
        }),
      }),
    );
    expect(execute).toHaveBeenCalledWith('run-v3');
  });
});

