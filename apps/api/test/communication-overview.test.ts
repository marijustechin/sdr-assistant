import { describe, expect, it } from 'vitest';

import type { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { CommunicationOverviewService } from '../src/modules/research-communication/communication-overview.service.js';

function serviceWith(input: {
  readonly researches: readonly { id: string }[];
  readonly sent: readonly { researchId: string; count: number }[];
  readonly executions: readonly { researchId: string }[];
  readonly replies: readonly {
    researchId: string;
    category: string;
    domain: string;
    recipientId: string;
  }[];
  readonly accounts: readonly { id: string; emailAddress: string }[];
  readonly states: readonly {
    emailAccountId: string;
    status: string;
    lastSuccessAt: Date | null;
    leaseUntil: Date | null;
    failureCode: string | null;
  }[];
}) {
  const prisma = {
    research: { findMany: async () => input.researches },
    researchRecipient: {
      groupBy: async () =>
        input.sent.map((row) => ({
          researchId: row.researchId,
          _count: { _all: row.count },
        })),
    },
    researchFirstContactExecution: {
      findMany: async () => input.executions,
    },
    communicationReply: {
      findMany: async () =>
        input.replies.map((reply) => ({
          researchId: reply.researchId,
          category: reply.category,
          send: {
            recipient: {
              id: reply.recipientId,
              domain: reply.domain,
            },
          },
        })),
    },
    emailAccount: { findMany: async () => input.accounts },
    mailboxSyncAccount: { findMany: async () => input.states },
  } as unknown as PrismaService;

  return new CommunicationOverviewService(prisma);
}

const replies = [
  {
    researchId: 'r1',
    category: 'INTERESTED',
    domain: 'alpha.test',
    recipientId: 'rec-1',
  },
  {
    researchId: 'r1',
    category: 'QUESTION',
    domain: 'beta.test',
    recipientId: 'rec-2',
  },
  {
    researchId: 'r2',
    category: 'INTERESTED',
    domain: 'alpha.test',
    recipientId: 'rec-3',
  },
];

describe('communication overview', () => {
  it('aggregates sent, replied and interested companies across researches', async () => {
    const overview = await serviceWith({
      researches: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }],
      sent: [{ researchId: 'r1', count: 3 }],
      executions: [{ researchId: 'r2' }],
      replies,
      accounts: [
        { id: 'a1', emailAddress: 'a1@example.test' },
        { id: 'a2', emailAddress: 'a2@example.test' },
      ],
      states: [
        {
          emailAccountId: 'a1',
          status: 'IDLE',
          lastSuccessAt: new Date('2026-12-14T10:00:00.000Z'),
          leaseUntil: null,
          failureCode: null,
        },
        {
          emailAccountId: 'a2',
          status: 'RUNNING',
          lastSuccessAt: new Date('2026-12-14T11:00:00.000Z'),
          leaseUntil: null,
          failureCode: null,
        },
      ],
    }).getOverview();

    expect(overview.summary).toEqual({
      emailsSent: 3,
      repliedCompanies: 2,
      interestedCompanies: 1,
    });
    expect(overview.researches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          researchId: 'r1',
          emailsSent: 3,
          repliedCompanies: 2,
          interestedCompanies: 1,
          communicationStarted: true,
        }),
        expect.objectContaining({
          researchId: 'r2',
          emailsSent: 0,
          repliedCompanies: 1,
          interestedCompanies: 1,
          communicationStarted: true,
        }),
        expect.objectContaining({
          researchId: 'r3',
          communicationStarted: false,
        }),
      ]),
    );
    expect(overview.lastCheckAt).toBe('2026-12-14T11:00:00.000Z');
    expect(overview.allCheckedAt).toBe('2026-12-14T10:00:00.000Z');
    expect(overview.checkTimesDiffer).toBe(true);
    expect(overview.mailboxes[1]?.running).toBe(true);
  });

  it('reports a single consistent check time when all mailboxes match', async () => {
    const at = new Date('2026-12-14T10:00:00.000Z');
    const overview = await serviceWith({
      researches: [],
      sent: [],
      executions: [],
      replies: [],
      accounts: [{ id: 'a1', emailAddress: 'a1@example.test' }],
      states: [
        {
          emailAccountId: 'a1',
          status: 'IDLE',
          lastSuccessAt: at,
          leaseUntil: null,
          failureCode: null,
        },
      ],
    }).getOverview();

    expect(overview.allCheckedAt).toBe(at.toISOString());
    expect(overview.lastCheckAt).toBe(at.toISOString());
    expect(overview.checkTimesDiffer).toBe(false);
  });

  it('handles no enabled mailboxes without inventing times', async () => {
    const overview = await serviceWith({
      researches: [],
      sent: [],
      executions: [],
      replies: [],
      accounts: [],
      states: [],
    }).getOverview();

    expect(overview.mailboxes).toEqual([]);
    expect(overview.lastCheckAt).toBeNull();
    expect(overview.allCheckedAt).toBeNull();
    expect(overview.checkTimesDiffer).toBe(false);
  });
});
