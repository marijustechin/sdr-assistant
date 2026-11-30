import { NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import type { SettingsService } from '../src/modules/settings/settings.service.js';
import { imapFingerprint } from '../src/modules/mailbox-sync/mailbox-account.js';
import { MailboxSyncStatusService } from '../src/modules/mailbox-sync/mailbox-sync.status.service.js';
import type {
  MailboxAccountState,
  MailboxFolderState,
  MailboxMessageRecord,
} from '../src/modules/mailbox-sync/mailbox-sync.types.js';
import {
  FakeMailboxReaderFactory,
  FakeSettingsService,
  InMemoryMailboxPersistence,
  syncService,
  syntheticAccount,
  testOptions,
} from './mailbox-sync.test-helpers.js';

const NOW = new Date('2026-11-28T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;

function record(
  accountId: string,
  identityKey: string,
  direction: 'INBOUND' | 'OUTBOUND',
): MailboxMessageRecord {
  return {
    emailAccountId: accountId,
    source: 'IMAP',
    direction,
    identityKey,
    rfcMessageId: identityKey.replace(/^mid:/, ''),
    threadKey: identityKey,
    inReplyTo: null,
    references: [],
    subject: 'synthetic',
    fromName: null,
    fromAddress: 'sales@example.test',
    to: [],
    cc: [],
    replyTo: [],
    sentAt: NOW,
    receivedAt: NOW,
    folderRole: direction === 'INBOUND' ? 'INBOX' : 'SENT',
    folderPath: direction === 'INBOUND' ? 'INBOX' : 'Sent',
    uidValidity: 1n,
    uid: 1n,
    sizeBytes: null,
    hasAttachments: false,
    attachmentCount: 0,
    attachments: [],
    bodyStatus: 'PARSED',
    bodyFormat: 'TEXT_PLAIN',
    bodyCiphertext: null,
    bodyChars: 0,
    bodyTruncated: false,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function state(
  accountId: string,
  fingerprint: string,
  overrides: Partial<MailboxAccountState> = {},
): MailboxAccountState {
  return {
    emailAccountId: accountId,
    imapFingerprint: fingerprint,
    status: 'IDLE',
    inboxFolderPath: null,
    sentFolderPath: null,
    inboxFolderFound: true,
    sentFolderFound: true,
    lastAttemptAt: null,
    lastSuccessAt: null,
    nextAttemptAt: null,
    failureCode: null,
    lastRunImported: 0,
    leaseToken: null,
    leaseUntil: null,
    ...overrides,
  };
}

function folder(
  accountId: string,
  role: 'INBOX' | 'SENT',
  overrides: Partial<MailboxFolderState> = {},
): MailboxFolderState {
  return {
    id: '',
    emailAccountId: accountId,
    role,
    path: role === 'INBOX' ? 'INBOX' : 'Sent',
    uidValidity: 1n,
    lastUid: 5n,
    uidNext: 6n,
    initialSyncCompleted: true,
    importedCount: 5,
    lastErrorCode: null,
    lastErrorAt: null,
    ...overrides,
  };
}

function harness() {
  const persistence = new InMemoryMailboxPersistence();
  const account = syntheticAccount('account-1');
  persistence.seedAccount(account);
  const settings = new FakeSettingsService(2);
  const service = new MailboxSyncStatusService(
    persistence,
    settings as unknown as SettingsService,
    { ...testOptions(), now: () => NOW },
  );

  return { persistence, account, settings, service };
}

describe('mailbox synchronization status', () => {
  it('returns NOT_SYNCED and due now for an account without state', async () => {
    const { persistence, account, service } = harness();

    const status = await service.getStatus(account.id);

    expect(status).toMatchObject({
      accountId: account.id,
      enabled: true,
      status: 'NOT_SYNCED',
      running: false,
      due: true,
      lastSuccessAt: null,
      lastAttemptAt: null,
      nextScheduledAt: null,
      lastRunImported: 0,
      failureCode: null,
      totals: { total: 0, inbound: 0, outbound: 0 },
      folders: [],
    });
  });

  it('reports counts, cursors, last success and the next due point', async () => {
    const { persistence, account, service } = harness();
    const lastSuccessAt = new Date(NOW.getTime() - 1 * HOUR);
    await persistence.createAccountState(
      state(account.id, imapFingerprint(account), {
        lastSuccessAt,
        lastRunImported: 3,
      }),
    );
    await persistence.saveFolderState(folder(account.id, 'INBOX'));
    await persistence.saveFolderState(folder(account.id, 'SENT'));
    persistence.seedMessage(record(account.id, 'mid:in-1', 'INBOUND'));
    persistence.seedMessage(record(account.id, 'mid:out-1', 'OUTBOUND'));

    const status = await service.getStatus(account.id);

    expect(status).toMatchObject({
      status: 'IDLE',
      due: false,
      nextScheduledAt: new Date(
        lastSuccessAt.getTime() + 12 * HOUR,
      ).toISOString(),
      lastRunImported: 3,
      totals: { total: 2, inbound: 1, outbound: 1 },
    });
    expect(status.folders).toEqual([
      {
        role: 'INBOX',
        importedCount: 5,
        lastUid: '5',
        uidNext: '6',
        initialSyncCompleted: true,
      },
      {
        role: 'SENT',
        importedCount: 5,
        lastUid: '5',
        uidNext: '6',
        initialSyncCompleted: true,
      },
    ]);

    // No message metadata is part of the status wire contract.
    const keys = JSON.stringify(status);
    expect(keys).not.toContain('subject');
    expect(keys).not.toContain('fromAddress');
    expect(keys).not.toContain('bodyCiphertext');
  });

  it('reports a running account with progress and no next check', async () => {
    const { persistence, account, service } = harness();
    await persistence.createAccountState(
      state(account.id, imapFingerprint(account), {
        status: 'RUNNING',
        leaseToken: 'token',
        leaseUntil: new Date(NOW.getTime() + 60_000),
        lastRunImported: 7,
        lastSuccessAt: new Date(NOW.getTime() - 13 * HOUR),
      }),
    );

    const status = await service.getStatus(account.id);

    expect(status).toMatchObject({
      status: 'RUNNING',
      running: true,
      due: false,
      nextScheduledAt: null,
      lastRunImported: 7,
    });
  });

  it('reports a failed account with its backoff and safe failure code', async () => {
    const { persistence, account, service } = harness();
    const nextAttemptAt = new Date(NOW.getTime() + 6 * HOUR);
    await persistence.createAccountState(
      state(account.id, imapFingerprint(account), {
        status: 'FAILED',
        failureCode: 'AUTHENTICATION_FAILED',
        nextAttemptAt,
        lastSuccessAt: new Date(NOW.getTime() - 13 * HOUR),
      }),
    );

    const status = await service.getStatus(account.id);

    expect(status).toMatchObject({
      status: 'FAILED',
      due: false,
      nextScheduledAt: nextAttemptAt.toISOString(),
      failureCode: 'AUTHENTICATION_FAILED',
    });
  });

  it('does not schedule a disabled account', async () => {
    const persistence = new InMemoryMailboxPersistence();
    const account = syntheticAccount('disabled', { enabled: false });
    persistence.seedAccount(account);
    const settings = new FakeSettingsService(2);
    const service = new MailboxSyncStatusService(
      persistence,
      settings as unknown as SettingsService,
      { ...testOptions(), now: () => NOW },
    );

    const status = await service.getStatus(account.id);

    expect(status).toMatchObject({
      enabled: false,
      status: 'NOT_SYNCED',
      due: false,
      nextScheduledAt: null,
    });
  });

  it('rejects an unknown account', async () => {
    const { service } = harness();

    await expect(service.getStatus('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('mailbox coverage projection', () => {
  it('reports a completed Sent scan without starting a synchronization', async () => {
    const persistence = new InMemoryMailboxPersistence();
    const account = syntheticAccount('account-1');
    persistence.seedAccount(account);
    await persistence.createAccountState(
      state(account.id, imapFingerprint(account), {
        status: 'IDLE',
        lastSuccessAt: NOW,
        sentFolderFound: true,
      }),
    );
    await persistence.saveFolderState(folder(account.id, 'SENT'));
    await persistence.saveFolderState(folder(account.id, 'INBOX'));
    const service = syncService(
      persistence,
      new FakeMailboxReaderFactory(),
      { ...testOptions(), now: () => NOW },
    );

    await expect(service.getCoverage()).resolves.toEqual([
      {
        emailAccountId: account.id,
        emailAddress: account.emailAddress,
        enabled: true,
        status: 'IDLE',
        sentFolderFound: true,
        sentInitialSyncCompleted: true,
        lastSuccessAt: NOW,
        failureCode: null,
      },
    ]);
  });

  it('reports an account whose Sent folder or initial scan is missing', async () => {
    const persistence = new InMemoryMailboxPersistence();
    const account = syntheticAccount('account-1');
    persistence.seedAccount(account);
    await persistence.createAccountState(
      state(account.id, imapFingerprint(account), {
        sentFolderFound: false,
        failureCode: 'MAILBOX_SYNC_FAILED',
      }),
    );
    await persistence.saveFolderState(
      folder(account.id, 'SENT', { initialSyncCompleted: false }),
    );
    const service = syncService(
      persistence,
      new FakeMailboxReaderFactory(),
      { ...testOptions(), now: () => NOW },
    );

    const [coverage] = await service.getCoverage();

    expect(coverage).toMatchObject({
      sentFolderFound: false,
      sentInitialSyncCompleted: false,
      failureCode: 'MAILBOX_SYNC_FAILED',
    });
  });
});
