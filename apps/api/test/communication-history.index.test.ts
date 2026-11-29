import { describe, expect, it } from 'vitest';

import { buildCounterpartyRows } from '../src/modules/communication-history/communication-history.index.js';
import { CommunicationHistoryIndexService } from '../src/modules/communication-history/communication-history.index.service.js';
import {
  InMemoryCommunicationHistoryStore,
  testAccount,
  testMessage,
} from './communication-history.test-helpers.js';

function key(row: {
  emailAccountId: string;
  threadKey: string;
  address: string;
}): string {
  return `${row.emailAccountId}\u0000${row.threadKey}\u0000${row.address}`;
}

function harness() {
  const store = new InMemoryCommunicationHistoryStore();
  const account = testAccount();
  store.seedAccount(account);
  const service = new CommunicationHistoryIndexService(store);

  return { store, account, service };
}

describe('communication history counterpart index', () => {
  it('normalizes addresses, accumulates directions and indexes unrelated mail', async () => {
    const { store, account, service } = harness();
    store.seedMessage(
      testMessage({
        id: 'out-1',
        threadKey: 'thread-1',
        direction: 'OUTBOUND',
        from: account.emailAddress,
        to: ['Sales@Company-1.Test', account.emailAddress],
        cc: ['SALES@company-1.test'],
        at: new Date('2026-11-01T10:00:00.000Z'),
      }),
    );
    store.seedMessage(
      testMessage({
        id: 'in-1',
        threadKey: 'thread-1',
        direction: 'INBOUND',
        from: 'REPLY@Company-1.Test',
        to: [account.emailAddress],
        at: new Date('2026-11-01T11:00:00.000Z'),
      }),
    );
    store.seedMessage(
      testMessage({
        id: 'out-2',
        threadKey: 'thread-2',
        direction: 'OUTBOUND',
        from: account.emailAddress,
        to: ['person@unrelated-company.example'],
        at: new Date('2026-11-02T09:00:00.000Z'),
      }),
    );

    await service.rebuildAll();

    expect(store.rows).toHaveLength(3);

    const company = store.row(
      'account-1',
      'thread-1',
      'sales@company-1.test',
    );
    expect(company).toMatchObject({
      domain: 'company-1.test',
      outboundCount: 1,
      inboundCount: 0,
    });
    expect(
      store.row('account-1', 'thread-1', 'reply@company-1.test'),
    ).toMatchObject({
      domain: 'company-1.test',
      outboundCount: 0,
      inboundCount: 1,
    });

    expect(
      store.row('account-1', 'thread-1', 'owner@example.test'),
    ).toBeUndefined();

    expect(
      store.row(
        'account-1',
        'thread-2',
        'person@unrelated-company.example',
      ),
    ).toMatchObject({
      domain: 'unrelated-company.example',
      outboundCount: 1,
      inboundCount: 0,
    });

    expect(company?.firstSeenAt.toISOString()).toBe(
      '2026-11-01T10:00:00.000Z',
    );
    expect(company?.lastSeenAt.toISOString()).toBe(
      '2026-11-01T10:00:00.000Z',
    );
  });

  it('is idempotent across a full rebuild', async () => {
    const { store, account, service } = harness();
    store.seedMessage(
      testMessage({
        id: 'out-1',
        threadKey: 'thread-1',
        direction: 'OUTBOUND',
        from: account.emailAddress,
        to: ['sales@company-1.test'],
      }),
    );

    await service.rebuildAll();
    const first = store.rows.map((row) => ({
      key: key(row),
      outbound: row.outboundCount,
      inbound: row.inboundCount,
    }));

    await service.rebuildAll();
    const second = store.rows.map((row) => ({
      key: key(row),
      outbound: row.outboundCount,
      inbound: row.inboundCount,
    }));

    expect(second).toEqual(first);
  });

  it('updates only named threads and keeps the update idempotent', async () => {
    const { store, account, service } = harness();
    store.seedMessage(
      testMessage({
        id: 'out-1',
        threadKey: 'thread-1',
        direction: 'OUTBOUND',
        from: account.emailAddress,
        to: ['sales@company-1.test'],
      }),
    );
    store.seedMessage(
      testMessage({
        id: 'out-2',
        threadKey: 'thread-2',
        direction: 'OUTBOUND',
        from: account.emailAddress,
        to: ['sales@company-2.test'],
      }),
    );

    await service.rebuildAll();
    const threadTwoBefore = store.row(
      'account-1',
      'thread-2',
      'sales@company-2.test',
    );

    store.seedMessage(
      testMessage({
        id: 'in-1',
        threadKey: 'thread-1',
        direction: 'INBOUND',
        from: 'reply@company-1.test',
      }),
    );

    await service.indexThreads('account-1', ['thread-1']);
    await service.indexThreads('account-1', ['thread-1']);

    expect(
      store.row('account-1', 'thread-1', 'sales@company-1.test'),
    ).toMatchObject({ outboundCount: 1, inboundCount: 0 });
    expect(
      store.row('account-1', 'thread-1', 'reply@company-1.test'),
    ).toMatchObject({ inboundCount: 1, outboundCount: 0 });
    expect(
      store.row('account-1', 'thread-2', 'sales@company-2.test'),
    ).toEqual(threadTwoBefore);
    expect(store.rows).toHaveLength(3);
  });

  it('adds a new thread incrementally and rebuilds from messages afterwards', async () => {
    const { store, account, service } = harness();
    store.seedMessage(
      testMessage({
        id: 'out-1',
        threadKey: 'thread-1',
        direction: 'OUTBOUND',
        from: account.emailAddress,
        to: ['sales@company-1.test'],
      }),
    );
    await service.rebuildAll();

    store.seedMessage(
      testMessage({
        id: 'out-2',
        threadKey: 'thread-2',
        direction: 'OUTBOUND',
        from: account.emailAddress,
        to: ['sales@company-2.test'],
      }),
    );
    await service.indexThreads('account-1', ['thread-2']);

    expect(
      store.row('account-1', 'thread-2', 'sales@company-2.test'),
    ).toMatchObject({ outboundCount: 1 });

    store.rows = [];
    await service.rebuildAccount('account-1');

    expect(store.rows).toHaveLength(2);
    expect(
      store.row('account-1', 'thread-1', 'sales@company-1.test'),
    ).toBeDefined();
    expect(
      store.row('account-1', 'thread-2', 'sales@company-2.test'),
    ).toBeDefined();
  });

  it('builds deterministic rows directly from messages', () => {
    const messages = [
      testMessage({
        id: 'out-1',
        threadKey: 'thread-1',
        direction: 'OUTBOUND',
        from: 'owner@example.test',
        to: ['A@Company.Test'],
      }),
    ];

    const first = buildCounterpartyRows(messages, [
      testAccount('account-1', 'owner@example.test'),
    ]);
    const second = buildCounterpartyRows(messages, [
      testAccount('account-1', 'owner@example.test'),
    ]);

    expect(first).toEqual(second);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      address: 'a@company.test',
      domain: 'company.test',
      outboundCount: 1,
      inboundCount: 0,
    });
  });
});
