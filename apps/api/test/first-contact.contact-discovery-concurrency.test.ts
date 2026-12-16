import { describe, expect, it } from 'vitest';

import type { CreateExecutionInput } from '../src/modules/first-contact/first-contact.store.js';
import { PrismaFirstContactStore } from '../src/modules/first-contact/prisma-first-contact.store.js';
import { PrismaContactDiscoveryStore } from '../src/modules/contact-discovery/contact-discovery.repository.js';
import type { PrismaService } from '../src/modules/prisma/prisma.service.js';

type FakeRun = {
  id: string;
  researchId: string;
  status: string;
  qualificationVersion: string;
  technicalFailureCount: number;
  publishedAt: Date | null;
  createdAt: Date;
  executionToken: string | null;
  executionLeaseUntil: Date | null;
  lastHeartbeatAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  error: string | null;
};

type FakeExecution = {
  id: string;
  researchId: string;
  emailAccountId: string;
  status: string;
  startMode: string;
  scheduledAt: Date;
  intervalMinutes: number;
  policyVersion: string;
  queueSourceRunId: string | null;
  coverageSnapshot: null;
  coverageAcknowledgedAt: Date;
  inputFingerprint: null;
  preflightCompletedAt: null;
  historyRefreshedAt: null;
  startedAt: null;
  lastProgressAt: null;
  nextSendAt: null;
  stoppedAt: null;
  completedAt: null;
  failureCode: null;
  leaseToken: null;
  leaseUntil: null;
  createdAt: Date;
  updatedAt: Date;
};

type FakeState = {
  runs: FakeRun[];
  executions: FakeExecution[];
};

function fakePrisma(state: FakeState): PrismaService {
  let transactionTail = Promise.resolve();

  const runMatches = (
    run: FakeRun,
    where: Record<string, unknown>,
  ): boolean => {
    if (typeof where.researchId === 'string' && run.researchId !== where.researchId) {
      return false;
    }
    if (typeof where.id === 'string' && run.id !== where.id) return false;
    if (
      typeof where.id === 'object' &&
      where.id !== null &&
      'not' in where.id &&
      run.id === String((where.id as { not: string }).not)
    ) {
      return false;
    }

    const status = where.status as
      | string
      | { readonly in?: readonly string[] }
      | undefined;
    if (typeof status === 'string' && run.status !== status) return false;
    if (
      typeof status === 'object' &&
      status !== null &&
      status.in !== undefined &&
      !status.in.includes(run.status)
    ) {
      return false;
    }

    const publishedAt = where.publishedAt as
      | { readonly not?: null }
      | undefined;
    if (publishedAt?.not === null && run.publishedAt === null) return false;

    return true;
  };

  const orderRuns = (
    runs: FakeRun[],
    orderBy: { readonly createdAt?: 'desc'; readonly publishedAt?: 'desc' },
  ): FakeRun[] => {
    if (orderBy.createdAt === 'desc') {
      return [...runs].sort(
        (left, right) => right.createdAt.getTime() - left.createdAt.getTime(),
      );
    }
    if (orderBy.publishedAt === 'desc') {
      return [...runs].sort(
        (left, right) =>
          (right.publishedAt?.getTime() ?? -Infinity) -
          (left.publishedAt?.getTime() ?? -Infinity),
      );
    }
    return runs;
  };

  const transaction = {
    $queryRaw: async () => [],
    leadQualificationRun: {
      findUnique: async ({
        where,
      }: {
        readonly where: { readonly id: string };
      }) => state.runs.find((run) => run.id === where.id) ?? null,
      findFirst: async ({
        where,
        orderBy = {},
      }: {
        readonly where: Record<string, unknown>;
        readonly orderBy?: {
          readonly createdAt?: 'desc';
          readonly publishedAt?: 'desc';
        };
      }) => {
        const matched = state.runs.filter((run) => runMatches(run, where));
        return orderRuns(matched, orderBy)[0] ?? null;
      },
      updateMany: async ({
        where,
        data,
      }: {
        readonly where: {
          readonly id: string;
          readonly OR?: readonly Record<string, unknown>[];
        };
        readonly data: Record<string, unknown>;
      }) => {
        const run = state.runs.find((candidate) => candidate.id === where.id);
        if (run === undefined) return { count: 0 };

        const matches = (condition: Record<string, unknown>): boolean => {
          const status = condition.status as
            | string
            | { readonly in?: readonly string[] }
            | undefined;
          if (typeof status === 'string' && run.status !== status) return false;
          if (
            typeof status === 'object' &&
            status !== null &&
            status.in !== undefined &&
            !status.in.includes(run.status)
          ) {
            return false;
          }
          const lease = condition.executionLeaseUntil as
            | { readonly lt?: Date }
            | undefined;
          if (
            lease?.lt !== undefined &&
            (run.executionLeaseUntil === null ||
              run.executionLeaseUntil.getTime() >= lease.lt.getTime())
          ) {
            return false;
          }
          return true;
        };

        if (where.OR !== undefined && !where.OR.some((condition) => matches(condition))) {
          return { count: 0 };
        }
        Object.assign(run, data);
        return { count: 1 };
      },
    },
    researchFirstContactExecution: {
      findUnique: async ({
        where,
      }: {
        readonly where: { readonly researchId: string };
      }) =>
        state.executions.find(
          (execution) => execution.researchId === where.researchId,
        ) ?? null,
      create: async ({ data }: { readonly data: CreateExecutionInput }) => {
        const now = new Date();
        const execution: FakeExecution = {
          id: `execution-${state.executions.length + 1}`,
          researchId: data.researchId,
          emailAccountId: data.emailAccountId,
          status: 'SCHEDULED',
          startMode: data.startMode,
          scheduledAt: data.scheduledAt,
          intervalMinutes: data.intervalMinutes,
          policyVersion: data.policyVersion,
          queueSourceRunId: data.queueSourceRunId,
          coverageSnapshot: null,
          coverageAcknowledgedAt: data.coverageAcknowledgedAt,
          inputFingerprint: null,
          preflightCompletedAt: null,
          historyRefreshedAt: null,
          startedAt: null,
          lastProgressAt: null,
          nextSendAt: null,
          stoppedAt: null,
          completedAt: null,
          failureCode: null,
          leaseToken: null,
          leaseUntil: null,
          createdAt: now,
          updatedAt: now,
        };
        state.executions.push(execution);
        return execution;
      },
    },
  };

  return {
    $transaction: <T>(
      callback: (client: typeof transaction) => Promise<T>,
    ): Promise<T> => {
      const next = transactionTail.then(() => callback(transaction));
      transactionTail = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    },
  } as unknown as PrismaService;
}

function state(): FakeState {
  const researchId = 'research-1';

  return {
    runs: [
      {
        id: 'run-failed',
        researchId,
        status: 'FAILED',
        qualificationVersion: 'contact-discovery-v3.1',
        technicalFailureCount: 1,
        publishedAt: null,
        createdAt: new Date('2026-12-14T09:00:00.000Z'),
        executionToken: null,
        executionLeaseUntil: null,
        lastHeartbeatAt: null,
        startedAt: null,
        completedAt: new Date('2026-12-14T09:30:00.000Z'),
        error: 'TECHNICAL_FAILURES_REMAIN',
      },
      {
        id: 'run-published',
        researchId,
        status: 'COMPLETED',
        qualificationVersion: 'contact-discovery-v3.1',
        technicalFailureCount: 0,
        publishedAt: new Date('2026-12-15T10:00:00.000Z'),
        createdAt: new Date('2026-12-15T09:00:00.000Z'),
        executionToken: null,
        executionLeaseUntil: null,
        lastHeartbeatAt: null,
        startedAt: new Date('2026-12-15T09:00:00.000Z'),
        completedAt: new Date('2026-12-15T10:00:00.000Z'),
        error: null,
      },
    ],
    executions: [],
  };
}

function activationInput(): CreateExecutionInput {
  return {
    researchId: 'research-1',
    emailAccountId: 'account-1',
    startMode: 'NOW',
    scheduledAt: new Date('2026-12-15T11:00:00.000Z'),
    intervalMinutes: 5,
    policyVersion: 'first-contact-v1',
    queueSourceRunId: 'run-published',
    coverageAcknowledgedAt: new Date('2026-12-15T11:00:00.000Z'),
  };
}

describe('first-contact activation and Contact Discovery resume serialization', () => {
  it('rechecks current Contact Discovery publication eligibility inside execution creation', async () => {
    const historical = state();
    await expect(
      new PrismaFirstContactStore(fakePrisma(historical)).createExecution(
        activationInput(),
      ),
    ).resolves.toBeDefined();

    const newerIncomplete = state();
    newerIncomplete.runs.push({
      id: 'run-newer',
      researchId: 'research-1',
      status: 'FAILED',
      qualificationVersion: 'contact-discovery-v3.1',
      technicalFailureCount: 2,
      publishedAt: null,
      createdAt: new Date('2026-12-16T09:00:00.000Z'),
      executionToken: null,
      executionLeaseUntil: null,
      lastHeartbeatAt: null,
      startedAt: null,
      completedAt: new Date('2026-12-16T09:30:00.000Z'),
      error: 'TECHNICAL_FAILURES_REMAIN',
    });
    await expect(
      new PrismaFirstContactStore(fakePrisma(newerIncomplete)).createExecution(
        activationInput(),
      ),
    ).rejects.toThrow(/newer Contact Discovery run is incomplete/i);

    const publishedFailures = state();
    const published = publishedFailures.runs.find(
      (run) => run.id === 'run-published',
    );
    if (published === undefined) {
      throw new Error('Expected a published run.');
    }
    published.technicalFailureCount = 23;
    await expect(
      new PrismaFirstContactStore(fakePrisma(publishedFailures)).createExecution(
        activationInput(),
      ),
    ).rejects.toThrow(
      /published Contact Discovery run contains unresolved technical failures/i,
    );
  });

  it('cannot create both a first-contact execution and an active Contact Discovery resume', async () => {
    for (const activationFirst of [true, false]) {
      const shared = state();
      const prisma = fakePrisma(shared);
      const firstContact = new PrismaFirstContactStore(prisma);
      const contactDiscovery = new PrismaContactDiscoveryStore(prisma);

      const activation = () => firstContact.createExecution(activationInput());
      const resume = () =>
        contactDiscovery.claimRun('run-failed', 'resume-token', 1_000);

      const results = await Promise.allSettled(
        activationFirst ? [activation(), resume()] : [resume(), activation()],
      );

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(
        1,
      );
      expect(results.filter((result) => result.status === 'rejected')).toHaveLength(
        1,
      );
      expect(
        shared.executions.length === 1 &&
          shared.runs.find((run) => run.id === 'run-failed')?.status === 'RUNNING',
      ).toBe(false);
    }
  });
});
