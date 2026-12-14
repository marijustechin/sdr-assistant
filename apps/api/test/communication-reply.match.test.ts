import { describe, expect, it } from 'vitest';

import { matchReplyToSend } from '../src/modules/communication-history/communication-reply.match.js';

const send = {
  id: 'send-1',
  rfcMessageId: 'message-1@example.test',
  recipientAddress: 'sales@alpha.test',
  recipientDomain: 'alpha.test',
  alternativeEmails: ['office@alpha.test'],
};

describe('reply matching', () => {
  it('links a direct In-Reply-To header with the recipient address', () => {
    expect(
      matchReplyToSend({
        sends: [send],
        message: {
          id: 'inbound-1',
          fromAddress: 'sales@alpha.test',
          inReplyTo: '<message-1@example.test>',
          references: [],
          threadKey: 'message-1@example.test',
        },
      }),
    ).toEqual(send);
  });

  it('links through References and a known alternative address', () => {
    expect(
      matchReplyToSend({
        sends: [send],
        message: {
          id: 'inbound-2',
          fromAddress: 'office@alpha.test',
          inReplyTo: null,
          references: ['<message-1@example.test>'],
          threadKey: 'root@example.test',
        },
      }),
    ).toEqual(send);
  });

  it('links a colleague from the same company domain', () => {
    expect(
      matchReplyToSend({
        sends: [send],
        message: {
          id: 'inbound-3',
          fromAddress: 'colleague@alpha.test',
          inReplyTo: '<message-1@example.test>',
          references: [],
          threadKey: 'message-1@example.test',
        },
      }),
    ).toEqual(send);
  });

  it('rejects a sender from an unrelated domain', () => {
    expect(
      matchReplyToSend({
        sends: [send],
        message: {
          id: 'inbound-4',
          fromAddress: 'person@unrelated.test',
          inReplyTo: '<message-1@example.test>',
          references: [],
          threadKey: 'message-1@example.test',
        },
      }),
    ).toBeNull();
  });

  it('rejects a message with no thread header', () => {
    expect(
      matchReplyToSend({
        sends: [send],
        message: {
          id: 'inbound-5',
          fromAddress: 'sales@alpha.test',
          inReplyTo: null,
          references: [],
          threadKey: 'other-thread@example.test',
        },
      }),
    ).toBeNull();
  });

  it('rejects an ambiguous match against two sends', () => {
    expect(
      matchReplyToSend({
        sends: [
          send,
          {
            ...send,
            id: 'send-2',
            rfcMessageId: 'message-2@example.test',
          },
        ],
        message: {
          id: 'inbound-6',
          fromAddress: 'sales@alpha.test',
          inReplyTo: '<message-1@example.test>',
          references: ['<message-2@example.test>'],
          threadKey: 'message-1@example.test',
        },
      }),
    ).toBeNull();
  });
});
