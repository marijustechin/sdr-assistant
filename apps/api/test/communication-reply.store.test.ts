import { describe, expect, it } from 'vitest';

import type { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { PrismaCommunicationReplyStore } from '../src/modules/communication-history/prisma-communication-reply.store.js';

function storeWith(input: {
  readonly sends: readonly unknown[];
  readonly messages: readonly unknown[];
}) {
  const created: Array<{
    messageId: string;
    researchId: string;
    sendId: string;
    inputFingerprint: string;
  }> = [];

  const prisma = {
    researchFirstContactSend: {
      findMany: async () => input.sends,
    },
    communicationMessage: {
      findMany: async () => input.messages,
    },
    communicationReply: {
      createMany: async ({
        data,
      }: {
        data: Array<{
          messageId: string;
          researchId: string;
          sendId: string;
          inputFingerprint: string;
        }>;
      }) => {
        created.push(...data);
        return { count: data.length };
      },
    },
  } as unknown as PrismaService;

  return {
    store: new PrismaCommunicationReplyStore(prisma),
    created,
  };
}

const send = {
  id: 'send-1',
  rfcMessageId: 'message-1@example.test',
  recipientAddress: 'sales@alpha.test',
  recipientDomain: 'alpha.test',
  recipient: { alternativeEmails: ['office@alpha.test'] },
  execution: { researchId: 'research-1' },
};

const replyMessage = {
  id: 'inbound-1',
  subject: 'Re: Initial email',
  fromAddress: 'sales@alpha.test',
  inReplyTo: '<message-1@example.test>',
  references: [],
  threadKey: 'message-1@example.test',
};

describe('Prisma reply linking', () => {
  it('creates one pending row for a reliably linked reply', async () => {
    const { store, created } = storeWith({
      sends: [send],
      messages: [replyMessage],
    });

    await expect(store.linkNewReplies('account-1')).resolves.toBe(1);

    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      messageId: 'inbound-1',
      researchId: 'research-1',
      sendId: 'send-1',
    });
    expect(created[0]?.inputFingerprint).toMatch(/^[a-f0-9]{64}$/);
  });

  it('never creates a row for an unrelated or header-less message', async () => {
    const { store, created } = storeWith({
      sends: [send],
      messages: [
        {
          ...replyMessage,
          id: 'inbound-2',
          inReplyTo: null,
          threadKey: 'unrelated-thread@example.test',
        },
        {
          ...replyMessage,
          id: 'inbound-3',
          fromAddress: 'person@unrelated.test',
        },
      ],
    });

    await expect(store.linkNewReplies('account-1')).resolves.toBe(0);
    expect(created).toHaveLength(0);
  });
});
