import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { CommunicationHistoryIndexService } from './communication-history.index.service.js';
import { derivePreviousContact } from './communication-history.match.js';
import {
  COMMUNICATION_HISTORY_STORE,
  type CommunicationHistoryStore,
} from './communication-history.store.js';
import type { CommunicationHistoryContract } from './communication-history.types.js';

/**
 * Reusable internal contract for research-specific previous-contact discovery.
 *
 * The index is derived and can be rebuilt. A missing account index (for example
 * immediately after deployment) is rebuilt before the query; the caller never
 * needs to know whether the index exists yet.
 */
@Injectable()
export class CommunicationHistoryService {
  constructor(
    @Inject(COMMUNICATION_HISTORY_STORE)
    private readonly store: CommunicationHistoryStore,
    private readonly indexService: CommunicationHistoryIndexService,
  ) {}

  async rebuildAll(): Promise<void> {
    await this.indexService.rebuildAll();
  }

  async rebuildAccount(emailAccountId: string): Promise<void> {
    await this.indexService.rebuildAccount(emailAccountId);
  }

  async getPreviousContactForResearch(
    researchId: string,
  ): Promise<CommunicationHistoryContract> {
    await this.ensureIndexed();

    const [research, messages, accounts, rows] = await Promise.all([
      this.store.loadResearch(researchId),
      this.store.loadMessages(),
      this.store.loadAccounts(),
      this.store.loadIndexRows(),
    ]);

    if (research === null) {
      throw new NotFoundException(`Research ${researchId} not found`);
    }

    return derivePreviousContact({
      research,
      messages,
      accounts,
      rows,
    });
  }

  /**
   * Builds missing account slices. A full rebuild is exposed separately for an
   * operator or a live-acceptance step; normal queries do not rebuild an
   * already populated index, so they remain read-only.
   */
  private async ensureIndexed(): Promise<void> {
    const [messageAccounts, indexedAccounts] = await Promise.all([
      this.store.listMessageAccountIds(),
      this.store.listIndexedAccountIds(),
    ]);
    const indexed = new Set(indexedAccounts);

    for (const accountId of messageAccounts) {
      if (!indexed.has(accountId)) {
        await this.indexService.rebuildAccount(accountId);
      }
    }
  }
}
