import { describe, expect, it } from 'vitest';

import type { MailboxMessageRecord } from '../src/modules/mailbox-sync/mailbox-sync.types.js';
import type { CommunicationReplyProcessor } from '../src/modules/communication-history/communication-reply.service.js';
import {
  FakeMailboxReader,
  FakeMailboxReaderFactory,
  InMemoryMailboxPersistence,
  fakeFolder,
  fakeMessage,
  syncService,
  syntheticAccount,
  testCipher,
  testOptions,
} from './mailbox-sync.test-helpers.js';

function messageById(
  messages: readonly MailboxMessageRecord[],
  messageId: string,
): MailboxMessageRecord {
  const message = messages.find(
    (candidate) => candidate.rfcMessageId === messageId,
  );
  if (message === undefined) throw new Error(`Missing message ${messageId}`);
  return message;
}

function harness(
  folders: ConstructorParameters<typeof FakeMailboxReader>[0],
  options = testOptions(),
  replyProcessor?: CommunicationReplyProcessor,
) {
  const persistence = new InMemoryMailboxPersistence();
  const account = syntheticAccount('account-1');
  persistence.seedAccount(account);
  const reader = new FakeMailboxReader(folders);
  const readers = new FakeMailboxReaderFactory();
  readers.add(account.id, reader);
  const service = syncService(
    persistence,
    readers,
    options,
    undefined,
    replyProcessor,
  );

  return { persistence, account, reader, readers, service };
}

const OLD_SENT_DATE = new Date('2020-01-01T00:00:00.000Z');
const OLD_INBOX_DATE = new Date('2024-01-01T00:00:00.000Z');
const RECENT_DATE = new Date('2026-06-01T00:00:00.000Z');

describe('mailbox initial and incremental import', () => {
  it('imports full Sent and only recent Inbox bodies, then is idempotent', async () => {
    const sentOld = fakeMessage({
      uid: 1,
      messageId: '<sent-old@example.test>',
      subject: 'Old sent outreach',
      date: OLD_SENT_DATE,
      text: 'Old sent body',
    });
    const sentNew = fakeMessage({
      uid: 2,
      messageId: '<sent-new@example.test>',
      subject: 'New sent outreach',
      date: RECENT_DATE,
      text: 'New sent body',
    });
    const inboxOld = fakeMessage({
      uid: 1,
      messageId: '<inbox-old@example.test>',
      subject: 'Old received message',
      date: OLD_INBOX_DATE,
      text: 'Old inbox body',
    });
    const inboxNew = fakeMessage({
      uid: 2,
      messageId: '<inbox-new@example.test>',
      subject: 'Recent received message',
      date: RECENT_DATE,
      text: 'Recent inbox body',
    });

    const { service, persistence, reader } = harness([
      fakeFolder('Sent', 'SENT', [sentOld, sentNew]),
      fakeFolder('INBOX', 'INBOX', [inboxOld, inboxNew]),
    ]);

    const outcome = await service.syncAccount('account-1');

    expect(outcome.status).toBe('COMPLETE');
    expect(outcome.imported).toBe(4);
    expect(outcome.sentFolderFound).toBe(true);
    expect(outcome.inboxFolderFound).toBe(true);
    expect(outcome.bodyUnavailable).toBe(0);

    const messages = persistence.messagesFor('account-1');
    expect(messages).toHaveLength(4);

    const oldSent = messageById(messages, 'sent-old@example.test');
    const newSent = messageById(messages, 'sent-new@example.test');
    const oldInbox = messageById(messages, 'inbox-old@example.test');
    const newInbox = messageById(messages, 'inbox-new@example.test');

    expect(oldSent.direction).toBe('OUTBOUND');
    expect(oldSent.bodyStatus).toBe('PARSED');
    expect(testCipher().decrypt(oldSent.bodyCiphertext!)).toBe(
      'Old sent body',
    );
    expect(newSent.bodyStatus).toBe('PARSED');

    expect(oldInbox.direction).toBe('INBOUND');
    expect(oldInbox.bodyStatus).toBe('SKIPPED');
    expect(oldInbox.bodyCiphertext).toBeNull();
    expect(newInbox.bodyStatus).toBe('PARSED');
    expect(testCipher().decrypt(newInbox.bodyCiphertext!)).toBe(
      'Recent inbox body',
    );

    expect(oldSent.subject).toBe('Old sent outreach');
    expect(oldSent.fromAddress).toBe('sales@example.test');
    expect(oldSent.to).toEqual([
      { name: null, address: 'buyer@example.test' },
    ]);
    expect(oldSent.sentAt).toEqual(OLD_SENT_DATE);
    expect(oldSent.receivedAt).toEqual(OLD_SENT_DATE);
    expect(oldInbox.subject).toBe('Old received message');
    expect(oldInbox.fromAddress).toBe('sales@example.test');

    // The old Inbox body was never downloaded; the Sent copies were.
    expect(reader.downloads.filter((entry) => entry.uid === 1)).toHaveLength(1);

    const sentFolder = await persistence.getFolderState('account-1', 'SENT');
    const inboxFolder = await persistence.getFolderState('account-1', 'INBOX');
    expect(sentFolder).toMatchObject({
      lastUid: 2n,
      uidNext: 3n,
      initialSyncCompleted: true,
    });
    expect(inboxFolder).toMatchObject({
      lastUid: 2n,
      uidNext: 3n,
      initialSyncCompleted: true,
    });

    const state = await persistence.getAccountState('account-1');
    expect(state).toMatchObject({
      status: 'IDLE',
      leaseToken: null,
      lastRunImported: 4,
      sentFolderFound: true,
      inboxFolderFound: true,
    });

    const fetchCallsAfterFirstRun = reader.fetchCalls.length;
    const second = await service.syncAccount('account-1');

    expect(second.status).toBe('COMPLETE');
    expect(second.imported).toBe(0);
    expect(persistence.messagesFor('account-1')).toHaveLength(4);
    expect(reader.fetchCalls).toHaveLength(fetchCallsAfterFirstRun);
  });

  it('fetches only new UIDs on an incremental run', async () => {
    const sentFolder = fakeFolder('Sent', 'SENT', [
      fakeMessage({ uid: 1, messageId: '<sent-1@example.test>', text: 'one' }),
      fakeMessage({ uid: 2, messageId: '<sent-2@example.test>', text: 'two' }),
    ]);
    const inboxFolder = fakeFolder('INBOX', 'INBOX', [
      fakeMessage({ uid: 1, messageId: '<inbox-1@example.test>', text: 'one' }),
      fakeMessage({ uid: 2, messageId: '<inbox-2@example.test>', text: 'two' }),
    ]);
    const { service, persistence, reader } = harness([
      sentFolder,
      inboxFolder,
    ]);

    await service.syncAccount('account-1');
    const callsAfterFirst = reader.fetchCalls.length;

    sentFolder.messages.push(
      fakeMessage({ uid: 3, messageId: '<sent-3@example.test>', text: 'three' }),
    );
    sentFolder.uidNext = 4;
    inboxFolder.messages.push(
      fakeMessage({ uid: 3, messageId: '<inbox-3@example.test>', text: 'three' }),
    );
    inboxFolder.uidNext = 4;

    const outcome = await service.syncAccount('account-1');

    expect(outcome.imported).toBe(2);
    expect(persistence.messagesFor('account-1')).toHaveLength(6);

    const newCalls = reader.fetchCalls.slice(callsAfterFirst);
    expect(newCalls.map((call) => [call.fromUid, call.toUid])).toEqual([
      [3, 3],
      [3, 3],
    ]);
  });

  it('handles UID gaps without inventing messages', async () => {
    const inbox = fakeFolder('INBOX', 'INBOX', [
      fakeMessage({ uid: 1, messageId: '<gap-1@example.test>', text: 'one' }),
      fakeMessage({ uid: 3, messageId: '<gap-3@example.test>', text: 'three' }),
      fakeMessage({ uid: 5, messageId: '<gap-5@example.test>', text: 'five' }),
    ]);

    const { service, persistence, reader } = harness([
      fakeFolder('Sent', 'SENT', []),
      inbox,
    ]);

    const outcome = await service.syncAccount('account-1');

    expect(outcome.status).toBe('COMPLETE');
    expect(outcome.imported).toBe(3);
    expect(persistence.messagesFor('account-1')).toHaveLength(3);

    const folder = await persistence.getFolderState('account-1', 'INBOX');
    expect(folder?.lastUid).toBe(5n);
    expect(folder?.initialSyncCompleted).toBe(true);
    expect(
      reader.fetchCalls
        .filter((call) => call.path === 'INBOX')
        .map((call) => [call.fromUid, call.toUid]),
    ).toEqual([
      [1, 2],
      [3, 4],
      [5, 5],
    ]);
  });

  it('rescans after a UIDVALIDITY change without duplicating history', async () => {
    const sent = fakeFolder('Sent', 'SENT', [
      fakeMessage({ uid: 1, messageId: '<stable@example.test>', text: 'one' }),
    ]);
    const { service, persistence } = harness([
      sent,
      fakeFolder('INBOX', 'INBOX', []),
    ]);

    await service.syncAccount('account-1');
    expect(persistence.messagesFor('account-1')).toHaveLength(1);

    sent.uidValidity = 555n;
    sent.messages.push(
      fakeMessage({ uid: 2, messageId: '<after-reset@example.test>', text: 'two' }),
    );
    sent.uidNext = 3;

    const outcome = await service.syncAccount('account-1');

    expect(outcome.imported).toBe(1);
    expect(persistence.messagesFor('account-1')).toHaveLength(2);
    expect(
      persistence.messagesFor('account-1').map((message) => message.rfcMessageId),
    ).toEqual(['stable@example.test', 'after-reset@example.test']);

    const folder = await persistence.getFolderState('account-1', 'SENT');
    expect(folder?.uidValidity).toBe(555n);
    expect(folder?.lastUid).toBe(2n);
  });

  it('keeps one row when the same Message-ID exists in Sent and Inbox', async () => {
    const same = fakeMessage({
      uid: 1,
      messageId: '<same@example.test>',
      text: 'same message',
    });
    const { service, persistence } = harness([
      fakeFolder('Sent', 'SENT', [same]),
      fakeFolder('INBOX', 'INBOX', [same]),
    ]);

    const outcome = await service.syncAccount('account-1');

    expect(outcome.imported).toBe(1);
    expect(persistence.messagesFor('account-1')).toHaveLength(1);
    expect(persistence.messagesFor('account-1')[0]?.direction).toBe(
      'OUTBOUND',
    );
  });

  it('preserves imported history when a message disappears from the mailbox', async () => {
    const sent = fakeFolder('Sent', 'SENT', [
      fakeMessage({
        uid: 1,
        messageId: '<deleted-later@example.test>',
        text: 'history survives',
      }),
    ]);
    const { service, persistence } = harness([
      sent,
      fakeFolder('INBOX', 'INBOX', []),
    ]);

    await service.syncAccount('account-1');
    expect(persistence.messagesFor('account-1')).toHaveLength(1);

    // The human deletes the message from the mailbox; the UID is not reused.
    sent.messages.length = 0;

    const outcome = await service.syncAccount('account-1');

    expect(outcome.imported).toBe(0);
    expect(persistence.messagesFor('account-1')).toHaveLength(1);
    expect(persistence.messagesFor('account-1')[0]?.rfcMessageId).toBe(
      'deleted-later@example.test',
    );
    expect(persistence.messagesFor('account-1')[0]?.bodyCiphertext).not.toBeNull();
  });

  it('preserves a seeded SMTP send when its Sent copy is imported', async () => {
    const now = new Date('2026-11-28T10:00:00.000Z');
    const smtpRecord: MailboxMessageRecord = {
      emailAccountId: 'account-1',
      source: 'SMTP_SEND',
      direction: 'OUTBOUND',
      identityKey: 'mid:smtp-sent@example.test',
      rfcMessageId: 'smtp-sent@example.test',
      threadKey: 'smtp-sent@example.test',
      inReplyTo: null,
      references: [],
      subject: 'Locally recorded send',
      fromName: null,
      fromAddress: 'sales@example.test',
      to: [{ name: null, address: 'buyer@example.test' }],
      cc: [],
      replyTo: [],
      sentAt: now,
      receivedAt: null,
      folderRole: 'SENT',
      folderPath: 'Sent',
      uidValidity: 0n,
      uid: 0n,
      sizeBytes: null,
      hasAttachments: false,
      attachmentCount: 0,
      attachments: [],
      bodyStatus: 'PARSED',
      bodyFormat: 'TEXT_PLAIN',
      bodyCiphertext: testCipher().encrypt('Local body'),
      bodyChars: 10,
      bodyTruncated: false,
      createdAt: now,
      updatedAt: now,
    };

    const { service, persistence } = harness([
      fakeFolder('Sent', 'SENT', [
        fakeMessage({
          uid: 1,
          messageId: '<smtp-sent@example.test>',
          text: 'Sent copy body',
        }),
      ]),
      fakeFolder('INBOX', 'INBOX', []),
    ]);
    persistence.seedMessage(smtpRecord);

    const outcome = await service.syncAccount('account-1');
    const messages = persistence.messagesFor('account-1');

    expect(outcome.imported).toBe(0);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.source).toBe('SMTP_SEND');
    expect(messages[0]?.subject).toBe('Locally recorded send');
  });
});

describe('reply processing after mailbox synchronization', () => {
  it('processes replies once the account import succeeds', async () => {
    const processed: string[] = [];
    const { service } = harness(
      [
        fakeFolder('Sent', 'SENT', []),
        fakeFolder('INBOX', 'INBOX', [
          fakeMessage({
            uid: 1,
            messageId: '<reply@example.test>',
            subject: 'Re: Initial email',
            date: RECENT_DATE,
            text: 'Please unsubscribe me.',
          }),
        ]),
      ],
      testOptions(),
      {
        processAccount: async (accountId) => {
          processed.push(accountId);
        },
      },
    );

    const outcome = await service.syncAccount('account-1');

    expect(outcome.status).toBe('COMPLETE');
    expect(processed).toEqual(['account-1']);
  });

  it('keeps a successful import when reply processing fails', async () => {
    const { service } = harness(
      [
        fakeFolder('Sent', 'SENT', []),
        fakeFolder('INBOX', 'INBOX', []),
      ],
      testOptions(),
      {
        processAccount: async () => {
          throw new Error('provider unavailable');
        },
      },
    );

    const outcome = await service.syncAccount('account-1');

    expect(outcome.status).toBe('COMPLETE');
  });

  it('starts a manual check for every enabled account', async () => {
    const persistence = new InMemoryMailboxPersistence();
    persistence.seedAccount(syntheticAccount('account-1'));
    persistence.seedAccount(syntheticAccount('account-2'));
    const service = syncService(
      persistence,
      new FakeMailboxReaderFactory(),
    );

    const result = await service.requestManualSyncAll();

    expect(result.accounts).toEqual([
      expect.objectContaining({ emailAccountId: 'account-1', status: 'STARTED' }),
      expect.objectContaining({ emailAccountId: 'account-2', status: 'STARTED' }),
    ]);
  });
});

describe('message content handling', () => {
  it('extracts plain text, HTML-only text and multipart alternatives', async () => {
    const { service, persistence, reader } = harness([
      fakeFolder('Sent', 'SENT', []),
      fakeFolder('INBOX', 'INBOX', [
        fakeMessage({
          uid: 1,
          messageId: '<plain@example.test>',
          text: 'Plain body',
        }),
        fakeMessage({
          uid: 2,
          messageId: '<html@example.test>',
          html: '<p>HTML <b>body</b></p>',
        }),
        fakeMessage({
          uid: 3,
          messageId: '<alternative@example.test>',
          text: 'Plain alternative',
          html: '<p>HTML alternative</p>',
        }),
      ]),
    ]);

    const outcome = await service.syncAccount('account-1');
    const messages = persistence.messagesFor('account-1');

    expect(outcome.imported).toBe(3);
    expect(messageById(messages, 'plain@example.test')).toMatchObject({
      bodyStatus: 'PARSED',
      bodyFormat: 'TEXT_PLAIN',
    });
    expect(
      testCipher().decrypt(
        messageById(messages, 'plain@example.test').bodyCiphertext!,
      ),
    ).toBe('Plain body');

    expect(messageById(messages, 'html@example.test')).toMatchObject({
      bodyStatus: 'PARSED',
      bodyFormat: 'TEXT_HTML',
    });
    expect(
      testCipher().decrypt(
        messageById(messages, 'html@example.test').bodyCiphertext!,
      ),
    ).toContain('HTML body');

    expect(messageById(messages, 'alternative@example.test')).toMatchObject({
      bodyStatus: 'PARSED',
      bodyFormat: 'TEXT_PLAIN',
    });
    expect(
      testCipher().decrypt(
        messageById(messages, 'alternative@example.test').bodyCiphertext!,
      ),
    ).toBe('Plain alternative');

    const alternativeDownloads = reader.downloads.filter(
      (entry) => entry.uid === 3,
    );
    expect(alternativeDownloads).toEqual([{ uid: 3, part: '1' }]);
  });

  it('stores attachment metadata without downloading attachment parts', async () => {
    const { service, persistence, reader } = harness([
      fakeFolder('Sent', 'SENT', []),
      fakeFolder('INBOX', 'INBOX', [
        fakeMessage({
          uid: 1,
          messageId: '<attachments@example.test>',
          text: 'Body with attachments',
          attachments: [
            {
              filename: 'offer.pdf',
              mimeType: 'application/pdf',
              sizeBytes: 1234,
            },
            { filename: 'logo.png', mimeType: 'image/png', sizeBytes: 99 },
          ],
        }),
      ]),
    ]);

    await service.syncAccount('account-1');
    const message = persistence.messagesFor('account-1')[0];

    expect(message).toMatchObject({
      hasAttachments: true,
      attachmentCount: 2,
    });
    expect(message?.attachments).toEqual([
      {
        filename: 'offer.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1234,
      },
      { filename: 'logo.png', mimeType: 'image/png', sizeBytes: 99 },
    ]);
    expect(reader.downloads).toEqual([{ uid: 1, part: '1' }]);
  });

  it('persists messages with missing text content and records them as unavailable', async () => {
    const { service, persistence } = harness([
      fakeFolder('Sent', 'SENT', []),
      fakeFolder('INBOX', 'INBOX', [
        fakeMessage({
          uid: 1,
          messageId: '<missing@example.test>',
          text: 'not downloadable',
          textPart: { missing: true },
        }),
        fakeMessage({
          uid: 2,
          messageId: '<notext@example.test>',
          noText: true,
        }),
      ]),
    ]);

    const outcome = await service.syncAccount('account-1');
    const messages = persistence.messagesFor('account-1');

    expect(outcome.status).toBe('COMPLETE');
    expect(outcome.bodyUnavailable).toBe(2);
    expect(messageById(messages, 'missing@example.test')).toMatchObject({
      bodyStatus: 'UNAVAILABLE',
      bodyFormat: 'TEXT_PLAIN',
      bodyCiphertext: null,
    });
    expect(messageById(messages, 'notext@example.test')).toMatchObject({
      bodyStatus: 'UNAVAILABLE',
      bodyFormat: 'NONE',
      bodyCiphertext: null,
    });
  });

  it('truncates an oversized body to the byte cap', async () => {
    const { service, persistence } = harness(
      [
        fakeFolder('Sent', 'SENT', []),
        fakeFolder('INBOX', 'INBOX', [
          fakeMessage({
            uid: 1,
            messageId: '<large@example.test>',
            text: 'abcdefghij',
          }),
        ]),
      ],
      testOptions({ maxBodyBytes: 5 }),
    );

    await service.syncAccount('account-1');
    const message = persistence.messagesFor('account-1')[0];

    expect(message).toMatchObject({
      bodyStatus: 'TRUNCATED',
      bodyTruncated: true,
      bodyChars: 5,
    });
    expect(testCipher().decrypt(message?.bodyCiphertext!)).toBe('abcde');
  });

  it('threads a reply through its References root', async () => {
    const { service, persistence } = harness([
      fakeFolder('Sent', 'SENT', [
        fakeMessage({
          uid: 1,
          messageId: '<root@example.test>',
          subject: 'Root outreach',
          text: 'Root body',
        }),
      ]),
      fakeFolder('INBOX', 'INBOX', [
        fakeMessage({
          uid: 1,
          messageId: '<reply@example.test>',
          subject: 'Re: Root outreach',
          inReplyTo: '<root@example.test>',
          references: ['<root@example.test>'],
          text: 'Reply body',
        }),
      ]),
    ]);

    await service.syncAccount('account-1');
    const messages = persistence.messagesFor('account-1');
    const root = messageById(messages, 'root@example.test');
    const reply = messageById(messages, 'reply@example.test');

    expect(root.threadKey).toBe('root@example.test');
    expect(reply.threadKey).toBe('root@example.test');
    expect(reply.inReplyTo).toBe('root@example.test');
    expect(reply.references).toEqual(['root@example.test']);
  });
});

describe('account selection and isolation', () => {
  it('sweeps only enabled accounts', async () => {
    const persistence = new InMemoryMailboxPersistence();
    const enabled = syntheticAccount('enabled-account');
    const disabled = syntheticAccount('disabled-account', { enabled: false });
    persistence.seedAccount(enabled);
    persistence.seedAccount(disabled);

    const readers = new FakeMailboxReaderFactory();
    readers.add(
      enabled.id,
      new FakeMailboxReader([
        fakeFolder('Sent', 'SENT', []),
        fakeFolder('INBOX', 'INBOX', []),
      ]),
    );
    // No reader for the disabled account: it must never be contacted.

    const service = syncService(persistence, readers);
    const outcomes = await service.syncEnabledAccounts();

    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]).toMatchObject({
      accountId: 'enabled-account',
      status: 'COMPLETE',
    });
    expect(readers.createCalls).toEqual(['enabled-account']);
    expect(await persistence.getAccountState('disabled-account')).toBeNull();
  });

  it('skips a disabled account before connecting', async () => {
    const persistence = new InMemoryMailboxPersistence();
    const account = syntheticAccount('disabled-account', { enabled: false });
    persistence.seedAccount(account);
    const readers = new FakeMailboxReaderFactory();
    const service = syncService(persistence, readers);

    const outcome = await service.syncAccount('disabled-account');

    expect(outcome).toMatchObject({
      status: 'SKIPPED',
      reason: 'ACCOUNT_DISABLED',
    });
    expect(readers.createCalls).toEqual([]);
  });

  it('skips an account while another live lease owns it', async () => {
    const { service, persistence, reader, readers } = harness([
      fakeFolder('Sent', 'SENT', []),
      fakeFolder('INBOX', 'INBOX', []),
    ]);

    await service.syncAccount('account-1');
    const createdAfterFirst = readers.createCalls.length;
    const now = new Date('2026-11-28T12:00:00.000Z');

    const acquired = await persistence.acquireLease(
      'account-1',
      'other-execution',
      now,
      new Date(now.getTime() + 60_000),
    );
    expect(acquired).toBe(true);

    const outcome = await service.syncAccount('account-1');

    expect(outcome).toMatchObject({
      status: 'SKIPPED',
      reason: 'LEASE_HELD',
    });
    expect(readers.createCalls).toHaveLength(createdAfterFirst);
    expect(reader.closeCalls).toBeGreaterThan(0);
  });

  it('isolates a failing account from a successful account', async () => {
    const persistence = new InMemoryMailboxPersistence();
    const first = syntheticAccount('account-1');
    const second = syntheticAccount('account-2');
    persistence.seedAccount(first);
    persistence.seedAccount(second);

    const readers = new FakeMailboxReaderFactory();
    const firstReader = new FakeMailboxReader([
      fakeFolder('Sent', 'SENT', [
        fakeMessage({ uid: 1, messageId: '<first@example.test>', text: 'one' }),
      ]),
      fakeFolder('INBOX', 'INBOX', []),
    ]);
    readers.add(first.id, firstReader);
    // No reader is registered for account-2: its connection fails.

    const service = syncService(persistence, readers);
    const outcomes = await service.syncEnabledAccounts();

    expect(outcomes).toHaveLength(2);
    expect(outcomes[0]).toMatchObject({
      accountId: 'account-1',
      status: 'COMPLETE',
    });
    expect(outcomes[1]).toMatchObject({
      accountId: 'account-2',
      status: 'FAILED',
      failureCode: 'CONNECTION_FAILED',
    });
    expect(persistence.messagesFor('account-1')).toHaveLength(1);

    const failedState = await persistence.getAccountState('account-2');
    expect(failedState).toMatchObject({
      status: 'FAILED',
      failureCode: 'CONNECTION_FAILED',
      leaseToken: null,
    });
  });
});
