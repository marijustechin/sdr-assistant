import { describe, expect, it } from 'vitest';

import {
  appendRawToSentFolder,
  type SentFolderClient,
} from '../src/modules/first-contact/first-contact.sent-copy.js';
import type { MailboxFolderDescriptor } from '../src/modules/mailbox-sync/mailbox-sync.types.js';

const inbox: MailboxFolderDescriptor = {
  path: 'INBOX',
  name: 'INBOX',
  specialUse: '\\Inbox',
  specialUseSource: 'special-use',
  selectable: true,
};

const sent: MailboxFolderDescriptor = {
  path: 'Sent Items',
  name: 'Sent Items',
  specialUse: '\\Sent',
  specialUseSource: 'special-use',
  selectable: true,
};

const raw = new Uint8Array(Buffer.from('original-mime'));
const sentAt = new Date('2026-12-01T10:00:00.000Z');
const rfcMessageId = 'fixed-id@example.test';

function client(overrides: Partial<SentFolderClient> = {}): SentFolderClient {
  return {
    listFolders: async () => [inbox, sent],
    hasMessageId: async () => false,
    append: async () => true,
    ...overrides,
  };
}

describe('Sent folder append', () => {
  it('discovers the actual Sent folder and appends the original bytes once', async () => {
    const appended: Array<{
      path: string;
      rawMessage: Uint8Array;
      sentAt: Date;
    }> = [];
    const result = await appendRawToSentFolder(
      client({
        append: async (path, rawMessage, at) => {
          appended.push({ path, rawMessage, sentAt: at });
          return true;
        },
      }),
      { rfcMessageId, rawMessage: raw, sentAt },
    );

    expect(result).toEqual({ status: 'SAVED' });
    expect(appended).toEqual([
      { path: 'Sent Items', rawMessage: raw, sentAt },
    ]);
  });

  it('does not append when the Message-ID already exists in Sent', async () => {
    let appendCalls = 0;
    const result = await appendRawToSentFolder(
      client({
        hasMessageId: async () => true,
        append: async () => {
          appendCalls += 1;
          return true;
        },
      }),
      { rfcMessageId, rawMessage: raw, sentAt },
    );

    expect(result).toEqual({ status: 'DUPLICATE' });
    expect(appendCalls).toBe(0);
  });

  it('fails closed when no Sent folder can be discovered', async () => {
    const result = await appendRawToSentFolder(
      client({ listFolders: async () => [inbox] }),
      { rfcMessageId, rawMessage: raw, sentAt },
    );

    expect(result).toEqual({
      status: 'FAILED',
      failureCode: 'SENT_FOLDER_NOT_FOUND',
    });
  });

  it('fails closed when the duplicate search fails', async () => {
    let appendCalls = 0;
    const result = await appendRawToSentFolder(
      client({
        hasMessageId: async () => {
          throw new Error('search unavailable');
        },
        append: async () => {
          appendCalls += 1;
          return true;
        },
      }),
      { rfcMessageId, rawMessage: raw, sentAt },
    );

    expect(result).toEqual({
      status: 'FAILED',
      failureCode: 'IMAP_SEARCH_FAILED',
    });
    expect(appendCalls).toBe(0);
  });

  it('reports an APPEND failure without a retry', async () => {
    let appendCalls = 0;
    const result = await appendRawToSentFolder(
      client({
        append: async () => {
          appendCalls += 1;
          throw new Error('append failed');
        },
      }),
      { rfcMessageId, rawMessage: raw, sentAt },
    );

    expect(result).toEqual({
      status: 'FAILED',
      failureCode: 'IMAP_APPEND_FAILED',
    });
    expect(appendCalls).toBe(1);
  });
});
