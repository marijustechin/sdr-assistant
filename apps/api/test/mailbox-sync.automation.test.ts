import { describe, expect, it } from 'vitest';

import { imapFingerprint } from '../src/modules/mailbox-sync/mailbox-account.js';
import { MailboxSyncError } from '../src/modules/mailbox-sync/mailbox-sync.errors.js';
import type {
  MailboxAccountSnapshot,
  MailboxAccountState,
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
const HOUR = 60 * 60 * 1000;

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

function harness(accounts: readonly MailboxAccountSnapshot[]) {
  const persistence = new InMemoryMailboxPersistence();
  const readers = new FakeMailboxReaderFactory();
  const clock = { value: NOW };
  const options = { ...testOptions(), now: () => clock.value };
  const service = syncService(persistence, readers, options);

  for (const account of accounts) {
    persistence.seedAccount(account);
  }

  return { persistence, readers, service, clock, options };
}

function seedReader(
  readers: FakeMailboxReaderFactory,
  account: MailboxAccountSnapshot,
  messageId = 'one@example.test',
): FakeMailboxReader {
  const reader = new FakeMailboxReader([
    fakeFolder('Sent', 'SENT', [
      fakeMessage({ uid: 1, messageId: `<${messageId}>`, text: 'one' }),
    ]),
    fakeFolder('INBOX', 'INBOX', []),
  ]);
  readers.add(account.id, reader);

  return reader;
}

describe('automatic synchronization due policy', () => {
  it('skips an account that is not yet due', async () => {
    const account = syntheticAccount('account-1');
    const { persistence, readers, service } = harness([account]);
    const state = accountState(account, {
      lastSuccessAt: new Date(NOW.getTime() - 11 * HOUR),
    });
    await persistence.createAccountState(state);
    const reader = seedReader(readers, account);

    const outcomes = await service.syncDueAccounts(2);

    expect(outcomes).toEqual([]);
    expect(readers.createCalls).toEqual([]);
    expect(reader.fetchCalls).toEqual([]);
    expect(persistence.messagesFor(account.id)).toHaveLength(0);
  });

  it('runs an account that is due and applies the current frequency', async () => {
    const account = syntheticAccount('account-1');
    const { persistence, readers, service } = harness([account]);
    await persistence.createAccountState(
      accountState(account, {
        lastSuccessAt: new Date(NOW.getTime() - 13 * HOUR),
      }),
    );
    seedReader(readers, account);

    const onceDaily = await service.syncDueAccounts(1);
    expect(onceDaily).toEqual([]);

    const twiceDaily = await service.syncDueAccounts(2);
    expect(twiceDaily).toHaveLength(1);
    expect(twiceDaily[0]).toMatchObject({
      accountId: account.id,
      status: 'COMPLETE',
      imported: 1,
    });
    expect(persistence.messagesFor(account.id)).toHaveLength(1);
  });

  it('recovers an overdue account after restart state and preserves cursors', async () => {
    const account = syntheticAccount('account-1');
    const { persistence, readers, service } = harness([account]);
    await persistence.createAccountState(
      accountState(account, {
        lastSuccessAt: new Date(NOW.getTime() - 25 * HOUR),
      }),
    );
    seedReader(readers, account);

    const outcomes = await service.syncDueAccounts(1);

    expect(outcomes[0]).toMatchObject({
      status: 'COMPLETE',
      imported: 1,
    });
    const folder = await persistence.getFolderState(account.id, 'SENT');
    expect(folder).toMatchObject({
      lastUid: 1n,
      uidNext: 2n,
      initialSyncCompleted: true,
    });
  });

  it('honours the failure backoff and retries only after it expires', async () => {
    const account = syntheticAccount('account-1');
    const { persistence, readers, service, clock } = harness([account]);
    readers.failWith = new MailboxSyncError(
      'AUTHENTICATION_FAILED',
      'Synthetic authentication failure.',
    );

    const failed = await service.syncAccount(account.id);
    expect(failed).toMatchObject({
      status: 'FAILED',
      failureCode: 'AUTHENTICATION_FAILED',
    });

    const state = await persistence.getAccountState(account.id);
    expect(state?.nextAttemptAt).toEqual(
      new Date(NOW.getTime() + 6 * HOUR),
    );

    readers.failWith = null;
    seedReader(readers, account);

    clock.value = new Date(NOW.getTime() + 1 * HOUR);
    expect(await service.syncDueAccounts(2)).toEqual([]);

    clock.value = new Date(NOW.getTime() + 7 * HOUR);
    const outcomes = await service.syncDueAccounts(2);
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]?.status).toBe('COMPLETE');
  });

  it('skips disabled accounts', async () => {
    const enabled = syntheticAccount('enabled-account');
    const disabled = syntheticAccount('disabled-account', { enabled: false });
    const { persistence, readers, service } = harness([enabled, disabled]);
    await persistence.createAccountState(
      accountState(enabled, {
        lastSuccessAt: new Date(NOW.getTime() - 13 * HOUR),
      }),
    );
    await persistence.createAccountState(
      accountState(disabled, {
        lastSuccessAt: new Date(NOW.getTime() - 13 * HOUR),
      }),
    );
    seedReader(readers, enabled);
    seedReader(readers, disabled);

    const outcomes = await service.syncDueAccounts(2);

    expect(outcomes.map((outcome) => outcome.accountId)).toEqual([
      enabled.id,
    ]);
    expect(readers.createCalls).toEqual([enabled.id]);
    expect(persistence.messagesFor(disabled.id)).toHaveLength(0);
  });

  it('isolates one account failure from the next account', async () => {
    const first = syntheticAccount('account-1');
    const second = syntheticAccount('account-2');
    const { persistence, readers, service } = harness([first, second]);
    await persistence.createAccountState(
      accountState(first, {
        lastSuccessAt: new Date(NOW.getTime() - 13 * HOUR),
      }),
    );
    await persistence.createAccountState(
      accountState(second, {
        lastSuccessAt: new Date(NOW.getTime() - 13 * HOUR),
      }),
    );
    seedReader(readers, first);
    // No reader for the second account: its connection fails.

    const outcomes = await service.syncDueAccounts(2);

    expect(outcomes).toHaveLength(2);
    expect(outcomes[0]).toMatchObject({
      accountId: first.id,
      status: 'COMPLETE',
    });
    expect(outcomes[1]).toMatchObject({
      accountId: second.id,
      status: 'FAILED',
      failureCode: 'CONNECTION_FAILED',
    });
    expect(persistence.messagesFor(first.id)).toHaveLength(1);
    expect(persistence.messagesFor(second.id)).toHaveLength(0);
  });

  it('does not start an account whose live lease is held', async () => {
    const account = syntheticAccount('account-1');
    const { persistence, readers, service } = harness([account]);
    await persistence.createAccountState(
      accountState(account, {
        lastSuccessAt: new Date(NOW.getTime() - 25 * HOUR),
      }),
    );
    seedReader(readers, account);

    await persistence.acquireLease(
      account.id,
      'other-execution',
      NOW,
      new Date(NOW.getTime() + 60_000),
    );

    expect(await service.syncDueAccounts(2)).toEqual([]);
    expect(readers.createCalls).toEqual([]);
  });
});
