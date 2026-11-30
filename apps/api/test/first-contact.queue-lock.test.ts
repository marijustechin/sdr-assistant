import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { assertCompositionUnlocked } from '../src/modules/first-contact/first-contact.guard.js';
import type { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { ResearchAttachmentsService } from '../src/modules/research-communication/research-attachments.service.js';
import { ResearchCommunicationService } from '../src/modules/research-communication/research-communication.service.js';

type Counters = {
  upserts: number;
  attachmentCreates: number;
  attachmentDeletes: number;
};

function prismaWith(
  executionStatus: string | null,
  counters: Counters = {
    upserts: 0,
    attachmentCreates: 0,
    attachmentDeletes: 0,
  },
): PrismaService {
  return {
    research: {
      findUnique: async ({ where }: { where: { id: string } }) => ({
        id: where.id,
      }),
    },
    researchFirstContactExecution: {
      findUnique: async () =>
        executionStatus === null ? null : { status: executionStatus },
    },
    researchCommunicationSettings: {
      findUnique: async () => null,
      upsert: async () => {
        counters.upserts += 1;
        return { emailAccountId: null };
      },
    },
    emailAccount: {
      findUnique: async () => ({ enabled: true }),
    },
    researchAttachment: {
      count: async () => 0,
      aggregate: async () => ({ _sum: { sizeBytes: 0 } }),
      create: async () => {
        counters.attachmentCreates += 1;
        throw new Error('the guard must reject before any attachment write');
      },
      findFirst: async () => ({ id: 'attachment-1' }),
      delete: async () => {
        counters.attachmentDeletes += 1;
        throw new Error('the guard must reject before any attachment delete');
      },
    },
  } as unknown as PrismaService;
}

describe('first-contact queue and composition protection', () => {
  it('locks composition while an execution is scheduled, preflighting, running or paused', async () => {
    for (const status of ['SCHEDULED', 'PREFLIGHT', 'RUNNING', 'PAUSED']) {
      await expect(
        assertCompositionUnlocked(prismaWith(status), 'research-1'),
      ).rejects.toBeInstanceOf(ConflictException);
    }

    for (const status of [null, 'COMPLETED', 'CANCELLED', 'FAILED']) {
      await expect(
        assertCompositionUnlocked(prismaWith(status), 'research-1'),
      ).resolves.toBeUndefined();
    }
  });

  it('rejects an initial-email edit and an account change while the backdrop is locked', async () => {
    const counters: Counters = {
      upserts: 0,
      attachmentCreates: 0,
      attachmentDeletes: 0,
    };
    const service = new ResearchCommunicationService(
      prismaWith('RUNNING', counters),
    );

    await expect(
      service.updateInitialEmail('research-1', 'Subject', 'Body'),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.updateEmailAccountAssignment('research-1', 'account-1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(counters.upserts).toBe(0);
  });

  it('still allows composition edits when no execution exists', async () => {
    const counters: Counters = {
      upserts: 0,
      attachmentCreates: 0,
      attachmentDeletes: 0,
    };
    const service = new ResearchCommunicationService(prismaWith(null, counters));

    await expect(
      service.updateInitialEmail('research-1', 'Subject', 'Body'),
    ).resolves.toEqual({ subject: 'Subject', body: 'Body' });
    expect(counters.upserts).toBe(1);
  });

  it('rejects attachment upload and removal while an execution is active', async () => {
    const counters: Counters = {
      upserts: 0,
      attachmentCreates: 0,
      attachmentDeletes: 0,
    };
    const service = new ResearchAttachmentsService(
      prismaWith('PAUSED', counters),
    );

    await expect(
      service.upload('research-1', {
        filename: 'synthetic.pdf',
        mimeType: 'application/pdf',
        content: Buffer.from('synthetic'),
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    await expect(
      service.remove('research-1', 'attachment-1'),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(counters.attachmentCreates).toBe(0);
    expect(counters.attachmentDeletes).toBe(0);
  });
});
