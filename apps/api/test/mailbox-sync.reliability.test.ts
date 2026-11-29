import { describe, expect, it } from 'vitest';

import { imapFingerprint } from '../src/modules/mailbox-sync/mailbox-account.js';
import { MailboxSyncError } from '../src/modules/mailbox-sync/mailbox-sync.errors.js';
import type {
  MailboxAccountState,
  MailboxMessageRecord,
} from '../src/modules/mailbox-sync/mailbox-sync.types.js';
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

function harness(
  folders: ConstructorParameters<typeof FakeMailboxReader>[0],
  options = testOptions(),
) {
  const persistence = new InMemoryMailboxPersistence();
  const account = syntheticAccount('account-1');
  persistence.seedAccount(account);
  const reader = new FakeMailboxReader(folders);
  const readers = new FakeMailboxReaderFactory();
  readers.add(account.id, reader);
  const service = syncService(persistence, readers, options);

  return { persistence, account, reader, readers, service };
}

function pendingRecord(accountId: string): MailboxMessageRecord {
  const now = new Date('2026-11-28T12:00:00.000Z');

  return {
    emailAccountId: accountId,
    source: 'IMAP',
    direction: 'OUTBOUND',
    identityKey: 'mid:stale@example.test',
    rfcMessageId: 'stale@example.test',
    threadKey: 'stale@example.test',
    inReplyTo: null,
    references: [],
    subject: 'Stale execution message',
    fromName: null,
    fromAddress: 'sales@example.test',
    to: [{ name: null, address: 'buyer@example.test' }],
    cc: [],
    replyTo: [],
    sentAt: now,
    receivedAt: now,
    folderRole: 'SENT',
    folderPath: 'Sent',
    uidValidity: 1n,
    uid: 1n,
    sizeBytes: 100,
    hasAttachments: false,
    attachmentCount: 0,
    attachments: [],
    bodyStatus: 'PARSED',
    bodyFormat: 'TEXT_PLAIN',
    bodyCiphertext: testCipher().encrypt('stale body'),
    bodyChars: 10,
    bodyTruncated: false,
    createdAt: now,
    updatedAt: now,
  };
}

describe('interruption and recovery', () => {
  it('writes neither messages nor a cursor when a chunk commit fails, then resumes', async () => {
    const { service, persistence } = harness([
      fakeFolder('Sent', 'SENT', [
        fakeMessage({ uid: 1, messageId: '<one@example.test>', text: 'one' }),
      ]),
      fakeFolder('INBOX', 'INBOX', []),
    ]);

    persistence.failNextCommit = new MailboxSyncError(
      'MAILBOX_SYNC_FAILED',
      'Synthetic commit failure.',
    );

    const failed = await service.syncAccount('account-1');

    expect(failed).toMatchObject({
      status: 'FAILED',
      failureCode: 'MAILBOX_SYNC_FAILED',
      imported: 0,
    });
    expect(persistence.messagesFor('account-1')).toHaveLength(0);
    expect(
      await persistence.getFolderState('account-1', 'SENT'),
    ).toMatchObject({
      lastUid: 0n,
      initialSyncCompleted: false,
    });

    const recovered = await service.syncAccount('account-1');

    expect(recovered.status).toBe('COMPLETE');
    expect(recovered.imported).toBe(1);
    expect(persistence.messagesFor('account-1')).toHaveLength(1);
    expect(
      await persistence.getFolderState('account-1', 'SENT'),
    ).toMatchObject({
      lastUid: 1n,
      initialSyncCompleted: true,
    });
  });

  it('keeps the committed prefix when a later body download fails, then resumes', async () => {
    const inbox = fakeFolder('INBOX', 'INBOX', [
      fakeMessage({ uid: 1, messageId: '<one@example.test>', text: 'one' }),
      fakeMessage({
        uid: 2,
        messageId: '<two@example.test>',
        text: 'two',
        textPart: { throwConnection: true },
      }),
      fakeMessage({ uid: 3, messageId: '<three@example.test>', text: 'three' }),
    ]);

    const { service, persistence } = harness(
      [fakeFolder('Sent', 'SENT', []), inbox],
      testOptions({ chunkSize: 1 }),
    );

    const failed = await service.syncAccount('account-1');

    expect(failed).toMatchObject({
      status: 'FAILED',
      failureCode: 'CONNECTION_FAILED',
    });
    expect(persistence.messagesFor('account-1')).toHaveLength(1);
    expect(
      await persistence.getFolderState('account-1', 'INBOX'),
    ).toMatchObject({ lastUid: 1n });

    const message = inbox.messages.find((candidate) => candidate.uid === 2);
    if (message === undefined) throw new Error('Missing synthetic message');
    const part = message.textParts.get('1');
    if (part === undefined) throw new Error('Missing synthetic body part');
    part.throwConnection = false;

    const recovered = await service.syncAccount('account-1');

    expect(recovered.status).toBe('COMPLETE');
    expect(recovered.imported).toBe(2);
    expect(persistence.messagesFor('account-1')).toHaveLength(3);
    expect(
      await persistence.getFolderState('account-1', 'INBOX'),
    ).toMatchObject({ lastUid: 3n });
  });
});

describe('account changes during execution', () => {
  it('stops without advancing the cursor when the account is disabled mid-run', async () => {
    const inbox = fakeFolder('INBOX', 'INBOX', [
      fakeMessage({ uid: 1, messageId: '<one@example.test>', text: 'one' }),
      fakeMessage({ uid: 2, messageId: '<two@example.test>', text: 'two' }),
      fakeMessage({ uid: 3, messageId: '<three@example.test>', text: 'three' }),
    ]);
    const { service, persistence, reader } = harness(
      [fakeFolder('Sent', 'SENT', []), inbox],
      testOptions({ chunkSize: 1 }),
    );

    reader.onFetch = (path, fromUid) => {
      if (path === 'INBOX' && fromUid === 2) {
        persistence.setAccountEnabled('account-1', false);
      }
    };

    const failed = await service.syncAccount('account-1');

    expect(failed).toMatchObject({
      status: 'FAILED',
      failureCode: 'ACCOUNT_DISABLED',
    });
    expect(persistence.messagesFor('account-1')).toHaveLength(1);
    expect(
      await persistence.getFolderState('account-1', 'INBOX'),
    ).toMatchObject({ lastUid: 1n });

    persistence.setAccountEnabled('account-1', true);
    reader.onFetch = undefined;

    const recovered = await service.syncAccount('account-1');

    expect(recovered.status).toBe('COMPLETE');
    expect(persistence.messagesFor('account-1')).toHaveLength(3);
    expect(
      await persistence.getFolderState('account-1', 'INBOX'),
    ).toMatchObject({ lastUid: 3n });
  });

  it('stops on an IMAP configuration change and rescans on the next run', async () => {
    const inbox = fakeFolder('INBOX', 'INBOX', [
      fakeMessage({ uid: 1, messageId: '<one@example.test>', text: 'one' }),
      fakeMessage({ uid: 2, messageId: '<two@example.test>', text: 'two' }),
      fakeMessage({ uid: 3, messageId: '<three@example.test>', text: 'three' }),
    ]);
    const { service, persistence, reader } = harness(
      [fakeFolder('Sent', 'SENT', []), inbox],
      testOptions({ chunkSize: 1 }),
    );

    reader.onFetch = (path, fromUid) => {
      if (path === 'INBOX' && fromUid === 2) {
        persistence.setImapHost('account-1', 'imap.changed.test');
      }
    };

    const failed = await service.syncAccount('account-1');

    expect(failed).toMatchObject({
      status: 'FAILED',
      failureCode: 'CONFIGURATION_CHANGED',
    });
    expect(persistence.messagesFor('account-1')).toHaveLength(1);
    expect(
      await persistence.getFolderState('account-1', 'INBOX'),
    ).toMatchObject({ lastUid: 1n });

    reader.onFetch = undefined;

    const recovered = await service.syncAccount('account-1');

    expect(recovered.status).toBe('COMPLETE');
    expect(persistence.messagesFor('account-1')).toHaveLength(3);
    expect(
      await persistence.getFolderState('account-1', 'INBOX'),
    ).toMatchObject({ lastUid: 3n });
  });
});

describe('execution ownership and lease guards', () => {
  it('rejects a stale token and requires a live lease to commit', async () => {
    const persistence = new InMemoryMailboxPersistence();
    const account = syntheticAccount('account-1');
    persistence.seedAccount(account);

    const state: MailboxAccountState = {
      emailAccountId: account.id,
      imapFingerprint: imapFingerprint(account),
      status: 'IDLE',
      inboxFolderPath: null,
      sentFolderPath: null,
      inboxFolderFound: false,
      sentFolderFound: false,
      lastAttemptAt: null,
      lastSuccessAt: null,
      nextAttemptAt: null,
      failureCode: null,
      lastRunImported: 0,
      leaseToken: null,
      leaseUntil: null,
    };
    await persistence.createAccountState(state);
    await persistence.saveFolderState({
      id: '',
      emailAccountId: account.id,
      role: 'SENT',
      path: 'Sent',
      uidValidity: 1n,
      lastUid: 0n,
      uidNext: 2n,
      initialSyncCompleted: false,
      importedCount: 0,
      lastErrorCode: null,
      lastErrorAt: null,
    });

    const now = new Date('2026-11-28T12:00:00.000Z');
    expect(
      await persistence.acquireLease(
        account.id,
        'token-a',
        now,
        new Date(now.getTime() + 60_000),
      ),
    ).toBe(true);

    const record = pendingRecord(account.id);
    const commit = (token: string, uidValidity: bigint, at = now) =>
      persistence.commitChunk({
        accountId: account.id,
        leaseToken: token,
        now: at,
        leaseUntil: new Date(at.getTime() + 60_000),
        imapFingerprint: imapFingerprint(account),
        role: 'SENT',
        uidValidity,
        expectedLastUid: 0n,
        newLastUid: 1n,
        uidNext: 2n,
        completed: true,
        messages: [record],
      });

    await expect(commit('token-b', 1n)).rejects.toMatchObject({
      code: 'EXECUTION_LOST',
    });
    expect(persistence.messagesFor(account.id)).toHaveLength(0);
    expect(
      await persistence.getFolderState(account.id, 'SENT'),
    ).toMatchObject({ lastUid: 0n });

    const later = new Date(now.getTime() + 120_000);
    expect(
      await persistence.acquireLease(
        account.id,
        'token-c',
        later,
        new Date(later.getTime() + 60_000),
      ),
    ).toBe(true);

    await expect(commit('token-a', 1n)).rejects.toMatchObject({
      code: 'EXECUTION_LOST',
    });

    await expect(commit('token-c', 1n, later)).resolves.toEqual({ inserted: 1 });
    expect(persistence.messagesFor(account.id)).toHaveLength(1);
    expect(
      await persistence.getFolderState(account.id, 'SENT'),
    ).toMatchObject({ lastUid: 1n, initialSyncCompleted: true });
  });

  it('caps attachment metadata for resource safety', async () => {
    const { service, persistence } = harness(
      [
        fakeFolder('Sent', 'SENT', []),
        fakeFolder('INBOX', 'INBOX', [
          fakeMessage({
            uid: 1,
            messageId: '<many-attachments@example.test>',
            text: 'body',
            attachments: [
              { filename: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1 },
              { filename: 'b.pdf', mimeType: 'application/pdf', sizeBytes: 2 },
              { filename: 'c.pdf', mimeType: 'application/pdf', sizeBytes: 3 },
            ],
          }),
        ]),
      ],
      testOptions({ maxAttachments: 2 }),
    );

    await service.syncAccount('account-1');
    const message = persistence.messagesFor('account-1')[0];

    expect(message?.attachmentCount).toBe(2);
    expect(message?.attachments).toEqual([
      { filename: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1 },
      { filename: 'b.pdf', mimeType: 'application/pdf', sizeBytes: 2 },
    ]);
  });
});
