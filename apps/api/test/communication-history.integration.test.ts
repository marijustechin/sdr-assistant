import { describe, expect, it } from 'vitest';

import type { CommunicationHistoryIndexPort } from '../src/modules/communication-history/communication-history.index.service.js';
import { MailboxSyncError } from '../src/modules/mailbox-sync/mailbox-sync.errors.js';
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

class FakeHistoryIndex implements CommunicationHistoryIndexPort {
  public readonly calls: Array<{
    emailAccountId: string;
    threadKeys: string[];
  }> = [];
  public fail = false;

  async indexThreads(
    emailAccountId: string,
    threadKeys: readonly string[],
  ): Promise<void> {
    if (this.fail) throw new Error('Synthetic index failure');
    this.calls.push({ emailAccountId, threadKeys: [...threadKeys] });
  }
}

function harness() {
  const persistence = new InMemoryMailboxPersistence();
  const account = syntheticAccount('account-1');
  persistence.seedAccount(account);

  const sent = fakeMessage({
    uid: 1,
    messageId: '<out-1@example.test>',
    subject: 'Synthetic outbound',
    to: [{ name: null, address: 'buyer@company.test' }],
  });
  const inbound = fakeMessage({
    uid: 1,
    messageId: '<in-1@example.test>',
    subject: 'Synthetic reply',
    from: { name: null, address: 'buyer@company.test' },
    to: [{ name: null, address: account.emailAddress }],
    inReplyTo: '<out-1@example.test>',
    references: ['<out-1@example.test>'],
  });
  const reader = new FakeMailboxReader([
    fakeFolder('Sent', 'SENT', [sent]),
    fakeFolder('INBOX', 'INBOX', [inbound]),
  ]);
  const readers = new FakeMailboxReaderFactory();
  readers.add(account.id, reader);
  const history = new FakeHistoryIndex();
  const service = syncService(
    persistence,
    readers,
    testOptions(),
    history,
  );

  return { persistence, account, reader, history, service };
}

describe('communication history index integration', () => {
  it('refreshes changed threads after a successful mailbox synchronization', async () => {
    const { service, history } = harness();

    const outcome = await service.syncAccount('account-1');

    expect(outcome.status).toBe('COMPLETE');
    expect(history.calls).toHaveLength(1);
    expect(history.calls[0]?.emailAccountId).toBe('account-1');
    expect(history.calls[0]?.threadKeys.length).toBeGreaterThan(0);
  });

  it('does not refresh the derived index after a failed synchronization', async () => {
    const { service, reader, history } = harness();
    reader.failOnFetch = () =>
      new MailboxSyncError('CONNECTION_FAILED', 'Synthetic failure');

    const outcome = await service.syncAccount('account-1');

    expect(outcome.status).toBe('FAILED');
    expect(history.calls).toHaveLength(0);
  });

  it('keeps a committed mailbox run successful if index maintenance fails', async () => {
    const { service, history } = harness();
    history.fail = true;

    const outcome = await service.syncAccount('account-1');

    expect(outcome.status).toBe('COMPLETE');
    expect(outcome.imported).toBe(2);
  });
});
