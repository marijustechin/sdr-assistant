import { describe, expect, it, vi } from 'vitest';

import { FirstContactRecipientCheckService } from '../src/modules/first-contact/first-contact.recipient-check.service.js';
import type { FirstContactService } from '../src/modules/first-contact/first-contact.service.js';
import type {
  FirstContactHistoryPort,
  FirstContactPolicyGate,
  FirstContactSemanticPort,
} from '../src/modules/first-contact/first-contact.ports.js';
import type { FirstContactStore } from '../src/modules/first-contact/first-contact.store.js';
import type {
  FirstContactStateView,
  RecipientRecord,
} from '../src/modules/first-contact/first-contact.types.js';
import type { PrismaService } from '../src/modules/prisma/prisma.service.js';

const NOW = new Date('2026-12-14T10:00:00.000Z');

function recipient(
  overrides: Partial<RecipientRecord> & Pick<RecipientRecord, 'id' | 'domain'>,
): RecipientRecord {
  return {
    id: overrides.id,
    researchId: 'research-1',
    sourceRunId: 'run-1',
    sourceCompanyIndex: 0,
    domain: overrides.domain,
    companyName: 'Synthetic company',
    primaryEmail: `contact@${overrides.domain}`,
    queuePrimaryEmail: `contact@${overrides.domain}`,
    alternativeEmails: [],
    selectionReason: 'SALES_DEPARTMENT',
    legalName: null,
    country: 'Latvia',
    qualificationDecision: 'ACCEPTED',
    profileAssociation: 'NONE',
    profile: null,
    status: 'PREPARED',
    decision: null,
    skipReason: null,
    evidenceSignature: null,
    evidenceMessageIds: [],
    lastAttemptAt: null,
    attemptCount: 0,
    ...overrides,
  };
}

function fakePrisma() {
  let check = null;
  let items = [];
  let sequence = 0;
  const suppressions = [];

  const checkWithItems = () => {
    if (check === null) return null;
    return {
      ...check,
      items: [...items].sort((left, right) =>
        left.recipientId.localeCompare(right.recipientId),
      ),
    };
  };

  const prisma = {
    $transaction: async (callback) => callback(prisma),
    research: {
      findUnique: async () => ({
        id: 'research-1',
        productId: 'product-1',
        country: 'Latvia',
        status: 'COMPLETED',
        product: {
          name: 'Thermo Abachi Cladding',
          description: 'Thermally modified Abachi cladding.',
          updatedAt: NOW,
        },
      }),
    },
    researchCommunicationSettings: {
      findUnique: async () => ({
        emailAccountId: 'account-1',
        initialEmailSubject: 'Test subject',
        initialEmailBody: 'Test body',
        recipientQueueSourceRunId: 'run-1',
      }),
    },
    researchRecipient: {
      findMany: async () => []
    },
    communicationSuppression: {
      findMany: async () => [...suppressions],
    },
    communicationMessage: {
      aggregate: async () => ({
        _count: { _all: 0 },
        _max: { createdAt: NOW, updatedAt: NOW, sentAt: NOW, receivedAt: NOW },
      }),
    },
    communicationReply: {
      aggregate: async () => ({
        _count: { _all: 0 },
        _max: { updatedAt: null, processedAt: null },
      }),
    },
    leadQualificationRun: {
      findFirst: async () => ({
        id: 'run-1',
        publishedAt: NOW,
        qualificationVersion: 'contact-discovery-v3.1',
      }),
    },
    researchRecipientCheck: {
      findUnique: async (args) => {
        if (check === null) return null;
        if (args?.include) return checkWithItems();
        if (args?.select?.id) return { id: check.id };
        return { ...check };
      },
      upsert: async (args) => {
        if (check === null) {
          check = {
            id: `check-${(sequence += 1)}`,
            researchId: args.where.researchId,
            status: 'RUNNING',
            startedAt: NOW,
            completedAt: null,
            lastProgressAt: NOW,
            processedCount: 0,
            totalCount: 0,
            inputFingerprint: null,
            failureCode: null,
            summary: null,
            ...args.create,
          };
        } else {
          Object.assign(check, args.update);
        }
        return check;
      },
      update: async (args) => {
        if (check === null) throw new Error('No check row');
        Object.assign(check, args.data);
        return args.include ? checkWithItems() : check;
      },
    },
    researchRecipientCheckItem: {
      deleteMany: async () => {
        items = [];
        return { count: 0 };
      },
      create: async (args) => {
        const row = {
          id: `item-${(sequence += 1)}`,
          ...args.data,
        };
        items.push(row);
        return row;
      },
    },
  };

  return { prisma, check: () => check, items: () => items, suppressions };
}

function makeService() {
  const fake = fakePrisma();
  const recipients = [
    recipient({ id: 'r1', domain: 'a.test' }),
    recipient({ id: 'r2', domain: 'b.test' }),
    recipient({ id: 'r3', domain: 'c.test' }),
    recipient({ id: 'r4', domain: 'd.test', status: 'SENT' }),
  ];

  const state = {
    execution: null,
    counts: {
      PREPARED: 3,
      ELIGIBLE: 0,
      SENDING: 0,
      SENT: 1,
      SKIPPED: 0,
      FAILED: 0,
      UNCERTAIN: 0,
    },
    readiness: {
      researchCompleted: true,
      publishedRunId: 'run-1',
      recipientsPrepared: true,
      recipientCount: 4,
      account: null,
      initialEmailConfigured: true,
      attachmentCount: 0,
      policyConfigured: true,
      blockingReasons: [],
    },
    suppressionCount: 1,
    coverage: { complete: true, failureCode: null, accounts: [] },
    replies: {
      summary: {
        total: 0,
        repliedCompanies: 0,
        interested: 0,
        questions: 0,
        negative: 0,
        autoReplies: 0,
        optOuts: 0,
        other: 0,
        pending: 0,
        failed: 0,
      },
      items: [],
    },
  } satisfies FirstContactStateView;

  const firstContact = {
    getState: vi.fn(async () => state),
    start: vi.fn(async () => {
      throw new Error('Check recipients must not start an execution.');
    }),
  };

  const store = {
    loadLaunchContext: async () => ({
      research: {
        id: 'research-1',
        status: 'COMPLETED',
        country: 'Latvia',
        productId: 'product-1',
      },
    }),
    loadRecipients: async () => recipients,
    findSuppression: async (input) =>
      input.domain === 'c.test'
        ? {
            id: 'suppression-1',
            scope: 'DOMAIN',
            value: 'c.test',
            reason: 'MANUAL',
            note: null,
            sourceMessageId: null,
            createdAt: NOW,
          }
        : null,
  };

  const history = {
    getContract: async () => ({
      researchId: 'research-1',
      coverage: {
        messageCount: 0,
        threadCount: 0,
        accountCount: 1,
        outboundCount: 0,
        inboundCount: 0,
        firstMessageAt: null,
        lastMessageAt: null,
        limitations: [],
      },
      companies: [],
      identifiedOutboundCompanyCount: 0,
      associatedInboundCompanyCount: 0,
      unambiguousAssociatedInboundCompanyCount: 0,
      noIdentifiedContactCompanyCount: 0,
      ambiguousAssociationCount: 0,
      ambiguousMessageCount: 0,
      ambiguousThreadCount: 0,
      ambiguousCompanyCount: 0,
      ambiguousAssociations: [],
      absenceIsNotProof: true,
    }),
    getPriorProducts: async (input) =>
      input.domain === 'b.test' ? ['product-1'] : [],
    getRecipientEvidence: async () => ({
      signature: 'empty',
      messageIds: [],
      inboundCount: 0,
      outboundCount: 0,
      inboundBodyIncomplete: false,
    }),
  };

  const semantic = {
    assess: vi.fn(async () => {
      throw new Error('Semantic assessment is not expected in this fixture.');
    }),
  };

  const policy = {
    assertSendAllowed: () => ({ allowed: true }),
    isConfigured: () => true,
    version: () => 'test-v1',
    messageFooter: () => null,
    assertLaunchAllowed: () => ({ allowed: true }),
  };

  const service = new FirstContactRecipientCheckService(
    store as unknown as FirstContactStore,
    history as unknown as FirstContactHistoryPort,
    semantic as unknown as FirstContactSemanticPort,
    policy as unknown as FirstContactPolicyGate,
    {
      now: () => new Date(NOW.getTime()),
    } as never,
    fake.prisma as unknown as PrismaService,
    firstContact as unknown as FirstContactService,
  );

  return { service, fake, recipients, firstContact, semantic };
}

async function waitForCompletion(
  service: FirstContactRecipientCheckService,
): Promise<Awaited<ReturnType<FirstContactRecipientCheckService['get']>>> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const state = await service.get('research-1');
    if (state.check?.status !== 'RUNNING') return state;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  throw new Error('Recipient check did not finish.');
}

describe('FirstContactRecipientCheckService', () => {
  it('stores a read-only preview without creating an execution or changing recipients', async () => {
    const { service, recipients, firstContact, semantic } = makeService();

    const started = await service.start('research-1');
    expect(started.check?.status).toBe('RUNNING');

    const completed = await waitForCompletion(service);
    expect(completed.check?.status).toBe('COMPLETED');
    expect(completed.check?.stale).toBe(false);
    expect(completed.check?.summary).toEqual({
      prepared: 4,
      checked: 3,
      previouslyContacted: 1,
      otherExcluded: 1,
      eligible: 1,
      notChecked: 1,
    });
    expect(completed.check?.items).toHaveLength(4);
    expect(completed.check?.items.find((item) => item.recipientId === 'r1'))
      .toMatchObject({ category: 'ELIGIBLE' });
    expect(completed.check?.items.find((item) => item.recipientId === 'r2'))
      .toMatchObject({
        category: 'PREVIOUSLY_CONTACTED',
        decision: 'SAME_PRODUCT',
      });
    expect(completed.check?.items.find((item) => item.recipientId === 'r3'))
      .toMatchObject({
        category: 'OTHER_EXCLUDED',
        decision: 'SUPPRESSED',
        skipReason: 'SUPPRESSED',
      });
    expect(completed.check?.items.find((item) => item.recipientId === 'r4'))
      .toMatchObject({ category: 'NOT_CHECKED' });
    expect(recipients.map((item) => item.status)).toEqual([
      'PREPARED',
      'PREPARED',
      'PREPARED',
      'SENT',
    ]);
    expect(firstContact.start).not.toHaveBeenCalled();
    expect(semantic.assess).not.toHaveBeenCalled();
  });

  it('marks a completed preview stale when the input data changes', async () => {
    const { service, fake } = makeService();
    await service.start('research-1');
    await waitForCompletion(service);

    fake.suppressions.push({
      id: 'suppression-2',
      scope: 'EMAIL',
      value: 'new@example.test',
      reason: 'OPT_OUT',
      sourceMessageId: 'message-1',
      createdAt: NOW,
    });

    const stale = await service.get('research-1');
    expect(stale.check?.status).toBe('COMPLETED');
    expect(stale.check?.stale).toBe(true);
    expect(stale.check?.summary).toBeNull();
    expect(stale.check?.items).toEqual([]);
    expect(stale.check?.lastCheckedAt).not.toBeNull();
  });
});
