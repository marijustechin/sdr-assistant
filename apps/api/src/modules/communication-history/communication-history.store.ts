import type {
  CommunicationHistoryAccount,
  CommunicationHistoryMessage,
  CommunicationHistoryResearch,
  CommunicationThreadCounterparty,
} from './communication-history.types.js';

export const COMMUNICATION_HISTORY_STORE = 'COMMUNICATION_HISTORY_STORE';

/**
 * Persistence boundary for the derived history index.
 *
 * Messages are authoritative. Replacing rows is always a full replacement for
 * the selected scope, which makes every update idempotent and lets a rebuild
 * recover from any stale or partially written index.
 */
export interface CommunicationHistoryStore {
  loadAccounts(): Promise<CommunicationHistoryAccount[]>;

  loadMessages(): Promise<CommunicationHistoryMessage[]>;

  loadMessagesForAccount(
    emailAccountId: string,
  ): Promise<CommunicationHistoryMessage[]>;

  loadMessagesForThreads(
    emailAccountId: string,
    threadKeys: readonly string[],
  ): Promise<CommunicationHistoryMessage[]>;

  loadResearch(
    researchId: string,
  ): Promise<CommunicationHistoryResearch | null>;

  loadIndexRows(): Promise<CommunicationThreadCounterparty[]>;

  listMessageAccountIds(): Promise<string[]>;

  listIndexedAccountIds(): Promise<string[]>;

  replaceAll(
    rows: readonly CommunicationThreadCounterparty[],
  ): Promise<void>;

  replaceAccount(
    emailAccountId: string,
    rows: readonly CommunicationThreadCounterparty[],
  ): Promise<void>;

  replaceThreads(
    emailAccountId: string,
    threadKeys: readonly string[],
    rows: readonly CommunicationThreadCounterparty[],
  ): Promise<void>;
}
