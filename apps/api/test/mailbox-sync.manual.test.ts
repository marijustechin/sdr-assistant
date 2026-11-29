import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { imapFingerprint } from '../src/modules/mailbox-sync/mailbox-account.js';
import { MailboxSyncController } from '../src/modules/mailbox-sync/mailbox-sync.controller.js';
import type { MailboxSyncStatusService } from '../src/modules/mailbox-sync/mailbox-sync.status.service.js';
import type { MailboxSyncService } from '../src/modules/mailbox-sync/mailbox-sync.service.js';
import type {
  MailboxAccountState,
  MailboxAccountSnapshot,
} from '../src/modules/mailbox-sync/mailbox-sync.types.js';
import {
  FakeMailboxReader,
  FakeMailboxReaderFactory,
  InMemoryMailboxPersistence,
  fakeFolder,
  fakeMessage,
  syncService,
  syntheticAccount,
  testOptions,
} from './mailbox-sync.test-helpers.js';

const NOW = new Date('2026-11-28T12:00:00.000Z');

function accountState(
  account: MailboxAccountSnapshot,
  overrides: Partial<MailboxAccountState> = {},
): MailboxAccountState {
  return {
    emailAccountId: account.id,
    imapFingerprint: imapFingerprint(account),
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

function harness() {
  const persistence = new InMemoryMailboxPersistence();
  const account = syntheticAccount('account-1');
  persistence.seedAccount(account);
  const reader = new FakeMailboxReader([
    fakeFolder('Sent', 'SENT', [
      fakeMessage({ uid: 1, messageId: '<manual@example.test>', text: 'one' }),
    ]),
    fakeFolder('INBOX', 'INBOX', []),
  ]);
  const readers = new FakeMailboxReaderFactory();
  readers.add(account.id, reader);
  const service = syncService(persistence, readers, {
    ...testOptions(),
    now: () => NOW,
  });

  return { persistence, account, reader, readers, service };
}

describe('manual mailbox synchronization', () => {
  it('starts asynchronously and returns before the import finishes', async () => {
    const { persistence, account, reader, service } = harness();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const originalListFolders = reader.listFolders.bind(reader);
    reader.listFolders = async () => {
      await gate;
      return originalListFolders();
    };

    const started = await service.requestManualSync(account.id);

    expect(started.startedAt).toBe(NOW.toISOString());
    expect(persistence.messagesFor(account.id)).toHaveLength(0);

    release();

    await vi.waitFor(async () => {
      const state = await persistence.getAccountState(account.id);
      expect(state?.status).toBe('IDLE');
    });
    expect(persistence.messagesFor(account.id)).toHaveLength(1);
  });

  it('rejects a disabled account', async () => {
    const persistence = new InMemoryMailboxPersistence();
    const account = syntheticAccount('disabled', { enabled: false });
    persistence.seedAccount(account);
    const readers = new FakeMailboxReaderFactory();
    const service = syncService(persistence, readers);

    await expect(service.requestManualSync(account.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(readers.createCalls).toEqual([]);
  });

  it('rejects an unknown account', async () => {
    const { service } = harness();

    await expect(service.requestManualSync('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects a second manual start while one is in flight', async () => {
    const { persistence, account, reader, service } = harness();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const originalListFolders = reader.listFolders.bind(reader);
    reader.listFolders = async () => {
      await gate;
      return originalListFolders();
    };

    await service.requestManualSync(account.id);

    await expect(service.requestManualSync(account.id)).rejects.toBeInstanceOf(
      ConflictException,
    );

    release();

    await vi.waitFor(async () => {
      const state = await persistence.getAccountState(account.id);
      expect(state?.status).toBe('IDLE');
    });
  });

  it('rejects a manual start while an automatic lease is live', async () => {
    const { persistence, account, service } = harness();
    await persistence.createAccountState(accountState(account));
    await persistence.acquireLease(
      account.id,
      'automatic',
      NOW,
      new Date(NOW.getTime() + 60_000),
    );

    await expect(service.requestManualSync(account.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('delegates the HTTP status and check-mail actions', async () => {
    const sync = {
      requestManualSync: vi.fn(async () => ({
        status: 'STARTED',
        startedAt: NOW.toISOString(),
      })),
    };
    const status = {
      getStatus: vi.fn(async () => ({ status: 'IDLE' })),
    };
    const controller = new MailboxSyncController(
      sync as unknown as MailboxSyncService,
      status as unknown as MailboxSyncStatusService,
    );

    await expect(controller.checkMail('account-1')).resolves.toEqual({
      status: 'STARTED',
      startedAt: NOW.toISOString(),
    });
    await expect(controller.getStatus('account-1')).resolves.toEqual({
      status: 'IDLE',
    });
  });
});
