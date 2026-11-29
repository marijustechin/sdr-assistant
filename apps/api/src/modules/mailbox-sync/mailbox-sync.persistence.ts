import type {
  MailboxAccountSnapshot,
  MailboxAccountState,
  MailboxChunkCommit,
  MailboxChunkCommitResult,
  MailboxFolderRole,
  MailboxFolderState,
  MailboxMessageSummary,
} from './mailbox-sync.types.js';

/**
 * Persistence port for mailbox acquisition. The service depends on this
 * interface, not on Prisma; the production adapter uses one transaction per
 * chunk and the tests use an atomic in-memory store.
 */
export interface MailboxPersistence {
  listEnabledAccounts(): Promise<MailboxAccountSnapshot[]>;

  getAccount(id: string): Promise<MailboxAccountSnapshot | null>;

  getAccountState(id: string): Promise<MailboxAccountState | null>;

  createAccountState(state: MailboxAccountState): Promise<void>;

  updateAccountState(
    id: string,
    patch: Partial<MailboxAccountState>,
  ): Promise<void>;

  /** Removes only cursor state; imported messages are never removed. */
  resetFolders(id: string): Promise<void>;

  getFolderState(
    id: string,
    role: MailboxFolderRole,
  ): Promise<MailboxFolderState | null>;

  /** All persisted folder cursors for one account. */
  listFolderStates(id: string): Promise<MailboxFolderState[]>;

  /** Total and per-direction message counts; never message content. */
  getMessageSummary(id: string): Promise<MailboxMessageSummary>;

  /** Upserts one folder cursor and returns the stored row. */
  saveFolderState(state: MailboxFolderState): Promise<MailboxFolderState>;

  /**
   * Takes the per-account execution lease. Returns false when another live
   * lease owns the account. An expired lease is taken over with a new token.
   */
  acquireLease(
    id: string,
    token: string,
    now: Date,
    leaseUntil: Date,
  ): Promise<boolean>;

  /**
   * Atomically persists a batch, advances the folder cursor and renews the
   * lease. Throws `ACCOUNT_DISABLED`, `CONFIGURATION_CHANGED`,
   * `EXECUTION_LOST` or `CURSOR_CONFLICT` when its guards fail; nothing is
   * written in that case.
   */
  commitChunk(input: MailboxChunkCommit): Promise<MailboxChunkCommitResult>;

  completeAccount(
    id: string,
    token: string,
    imported: number,
    now: Date,
  ): Promise<void>;

  failAccount(
    id: string,
    token: string,
    failureCode: string,
    imported: number,
    now: Date,
    nextAttemptAt: Date | null,
  ): Promise<void>;
}
