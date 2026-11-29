import { Inject, Injectable } from '@nestjs/common';

import { buildCounterpartyRows } from './communication-history.index.js';
import {
  COMMUNICATION_HISTORY_STORE,
  type CommunicationHistoryStore,
} from './communication-history.store.js';

export const COMMUNICATION_HISTORY_INDEX = 'COMMUNICATION_HISTORY_INDEX';

/** The narrow interface mailbox synchronization needs after a successful run. */
export interface CommunicationHistoryIndexPort {
  indexThreads(
    emailAccountId: string,
    threadKeys: readonly string[],
  ): Promise<void>;
}

/**
 * Rebuilds the derived thread-level index from authoritative messages.
 *
 * Every write replaces the selected scope (all, one account, or named
 * threads), so rerunning it is idempotent and a full rebuild is the recovery
 * path for a stale index.
 */
@Injectable()
export class CommunicationHistoryIndexService
  implements CommunicationHistoryIndexPort
{
  constructor(
    @Inject(COMMUNICATION_HISTORY_STORE)
    private readonly store: CommunicationHistoryStore,
  ) {}

  async rebuildAll(): Promise<void> {
    const [accounts, messages] = await Promise.all([
      this.store.loadAccounts(),
      this.store.loadMessages(),
    ]);

    await this.store.replaceAll(buildCounterpartyRows(messages, accounts));
  }

  async rebuildAccount(emailAccountId: string): Promise<void> {
    const [accounts, messages] = await Promise.all([
      this.store.loadAccounts(),
      this.store.loadMessagesForAccount(emailAccountId),
    ]);

    await this.store.replaceAccount(
      emailAccountId,
      buildCounterpartyRows(messages, accounts),
    );
  }

  async indexThreads(
    emailAccountId: string,
    threadKeys: readonly string[],
  ): Promise<void> {
    const uniqueThreads = [...new Set(threadKeys)];
    if (uniqueThreads.length === 0) return;

    const [accounts, messages] = await Promise.all([
      this.store.loadAccounts(),
      this.store.loadMessagesForThreads(emailAccountId, uniqueThreads),
    ]);

    await this.store.replaceThreads(
      emailAccountId,
      uniqueThreads,
      buildCounterpartyRows(messages, accounts),
    );
  }
}
