import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import {
  COMMUNICATION_HISTORY_INDEX,
  type CommunicationHistoryIndexPort,
} from '../communication-history/communication-history.index.service.js';
import {
  COMMUNICATION_REPLY_PROCESSOR,
  type CommunicationReplyProcessor,
} from '../communication-history/communication-reply.service.js';

import { imapFingerprint } from './mailbox-account.js';
import type { MailboxBodyCipher } from '../platform/crypto/mailbox-content-cipher.js';
import { discoverMailboxFolders } from './mailbox-folder-discovery.js';
import {
  collectAttachmentMetadata,
  htmlToText,
  normalizeParticipants,
  normalizeSubject,
  selectTextPart,
  truncateTextToUtf8Bytes,
} from './mailbox-message.body.js';
import {
  buildIdentityKey,
  buildThreadKey,
  canonicalizeMessageId,
  canonicalizeReferences,
} from './mailbox-message.identity.js';
import { MailboxSyncError } from './mailbox-sync.errors.js';
import {
  isMailboxSyncDue,
  retryDelayMs,
} from './mailbox-sync.schedule.js';
import {
  MAILBOX_BODY_CIPHER,
  MAILBOX_PERSISTENCE,
  MAILBOX_READER_FACTORY,
  MAILBOX_SYNC_OPTIONS,
} from './mailbox-sync.tokens.js';
import type { MailboxPersistence } from './mailbox-sync.persistence.js';
import type {
  MailboxFolderSession,
  MailboxReader,
  MailboxReaderFactory,
} from './mailbox-sync.reader.js';
import type {
  MailboxAccountCoverage,
  MailboxAccountOutcome,
  MailboxAccountSnapshot,
  MailboxBodyFormat,
  MailboxBodyStatus,
  MailboxFolderDescriptor,
  MailboxFolderRole,
  MailboxMessageRecord,
  MailboxSyncOptions,
  RawMailboxMessage,
} from './mailbox-sync.types.js';

type FolderSyncResult = {
  readonly imported: number;
  readonly bodyUnavailable: number;
  readonly changedThreadKeys: ReadonlySet<string>;
};

type BuiltMessage = {
  readonly record: MailboxMessageRecord;
  readonly bodyUnavailable: boolean;
};

/**
 * Mailbox acquisition core.
 *
 * It imports full Sent history and full Inbox metadata, downloading Inbox
 * bodies only inside the accepted lookback. Every chunk is persisted with its
 * cursor by the persistence port, so an interruption resumes from the last
 * committed UID. It never writes to the mailbox, never sends mail and never
 * touches research or semantic analysis.
 */
@Injectable()
export class MailboxSyncService {
  private readonly logger = new Logger(MailboxSyncService.name);
  private readonly manualInFlight = new Set<string>();

  constructor(
    @Inject(MAILBOX_PERSISTENCE)
    private readonly persistence: MailboxPersistence,
    @Inject(MAILBOX_READER_FACTORY)
    private readonly readerFactory: MailboxReaderFactory,
    @Inject(MAILBOX_BODY_CIPHER)
    private readonly bodyCipher: MailboxBodyCipher,
    @Inject(MAILBOX_SYNC_OPTIONS)
    private readonly options: MailboxSyncOptions,
    @Optional()
    @Inject(COMMUNICATION_HISTORY_INDEX)
    private readonly historyIndex?: CommunicationHistoryIndexPort,
    @Optional()
    @Inject(COMMUNICATION_REPLY_PROCESSOR)
    private readonly replyProcessor?: CommunicationReplyProcessor,
  ) {}

  /** Runs every enabled account sequentially; one failure never stops another. */
  async syncEnabledAccounts(): Promise<MailboxAccountOutcome[]> {
    const accounts = await this.persistence.listEnabledAccounts();
    const outcomes: MailboxAccountOutcome[] = [];

    for (const account of accounts) {
      outcomes.push(await this.syncAccount(account.id));
    }

    return outcomes;
  }

  /**
   * Automatic sweep: only enabled accounts whose persisted state says they are
   * due are attempted. The frequency is recomputed from the global setting on
   * every call, so a settings change takes effect without touching cursors.
   * One account's state read or run failure never blocks the next account.
   */
  async syncDueAccounts(perDay: number): Promise<MailboxAccountOutcome[]> {
    const accounts = await this.persistence.listEnabledAccounts();
    const outcomes: MailboxAccountOutcome[] = [];

    for (const account of accounts) {
      try {
        const state = await this.persistence.getAccountState(account.id);

        if (!isMailboxSyncDue(state, this.options.now(), perDay)) continue;

        outcomes.push(await this.syncAccount(account.id));
      } catch {
        // The raw error may contain provider or database detail; only a safe
        // account-level diagnostic is logged.
        this.logger.warn(
          `Mailbox synchronization due check failed for account ${account.id}.`,
        );
      }
    }

    return outcomes;
  }

  /**
   * Read-only coverage of every enabled account. A consumer that must act on
   * the history (first contact) requires `sentFolderFound` and a completed
   * initial Sent scan before it may treat "no prior message" as usable input.
   * This method never starts a synchronization.
   */
  async getCoverage(): Promise<MailboxAccountCoverage[]> {
    const accounts = await this.persistence.listEnabledAccounts();
    const coverage: MailboxAccountCoverage[] = [];

    for (const account of accounts) {
      const [state, folders] = await Promise.all([
        this.persistence.getAccountState(account.id),
        this.persistence.listFolderStates(account.id),
      ]);
      const sent =
        folders.find((folder) => folder.role === 'SENT') ?? null;

      coverage.push({
        emailAccountId: account.id,
        emailAddress: account.emailAddress,
        enabled: account.enabled,
        status: state?.status ?? 'NOT_SYNCED',
        sentFolderFound: state?.sentFolderFound ?? false,
        sentInitialSyncCompleted: sent?.initialSyncCompleted ?? false,
        lastSuccessAt: state?.lastSuccessAt ?? null,
        failureCode: state?.failureCode ?? null,
      });
    }

    return coverage;
  }

  /**
   * Starts a manual run asynchronously. The HTTP caller returns immediately;
   * the existing lease protects against a concurrent automatic or manual run.
   * The in-process set closes the small window between this check and lease
   * acquisition for a double click.
   */
  async requestManualSync(
    emailAccountId: string,
  ): Promise<{
    readonly status: 'STARTED';
    readonly startedAt: string;
  }> {
    const account = await this.persistence.getAccount(emailAccountId);

    if (account === null) {
      throw new NotFoundException(`Email account ${emailAccountId} not found`);
    }

    if (!account.enabled) {
      throw new ConflictException(
        'Disabled email accounts cannot be synchronized.',
      );
    }

    const state = await this.persistence.getAccountState(emailAccountId);
    const now = this.options.now();

    if (
      state?.leaseUntil !== null &&
      state?.leaseUntil !== undefined &&
      state.leaseUntil.getTime() > now.getTime()
    ) {
      throw new ConflictException(
        'Mailbox synchronization is already running.',
      );
    }

    if (this.manualInFlight.has(emailAccountId)) {
      throw new ConflictException(
        'Mailbox synchronization is already starting.',
      );
    }

    this.manualInFlight.add(emailAccountId);

    void this.syncAccount(emailAccountId)
      .catch(() => {
        this.logger.warn(
          `Manual mailbox synchronization for account ${emailAccountId} failed.`,
        );
      })
      .finally(() => {
        this.manualInFlight.delete(emailAccountId);
      });

    return { status: 'STARTED', startedAt: now.toISOString() };
  }

  /**
   * Starts one asynchronous manual check for every enabled account. An
   * already-running account is reported, not treated as a failure, so one busy
   * mailbox cannot block the others. The caller polls the mailbox states for
   * progress; this method never waits for IMAP or reply interpretation.
   */
  async requestManualSyncAll(): Promise<{
    readonly startedAt: string;
    readonly accounts: readonly {
      readonly emailAccountId: string;
      readonly emailAddress: string;
      readonly status: 'STARTED' | 'ALREADY_RUNNING' | 'FAILED';
    }[];
  }> {
    const accounts = await this.persistence.listEnabledAccounts();
    const results: {
      emailAccountId: string;
      emailAddress: string;
      status: 'STARTED' | 'ALREADY_RUNNING' | 'FAILED';
    }[] = [];
    const startedAt = this.options.now().toISOString();

    for (const account of accounts) {
      try {
        await this.requestManualSync(account.id);
        results.push({
          emailAccountId: account.id,
          emailAddress: account.emailAddress,
          status: 'STARTED',
        });
      } catch (error) {
        results.push({
          emailAccountId: account.id,
          emailAddress: account.emailAddress,
          status:
            error instanceof ConflictException ? 'ALREADY_RUNNING' : 'FAILED',
        });
      }
    }

    return { startedAt, accounts: results };
  }

  /**
   * Synchronizes one account. A disabled account is skipped before any IMAP
   * connection. A live lease held by another execution skips the account. Any
   * failure releases this execution's lease and is recorded as a safe code.
   */
  async syncAccount(emailAccountId: string): Promise<MailboxAccountOutcome> {
    let account: MailboxAccountSnapshot | null = null;
    let reader: MailboxReader | null = null;
    let leaseToken: string | null = null;
    let imported = 0;
    let bodyUnavailable = 0;
    let inboxFolderFound = false;
    let sentFolderFound = false;
    const changedThreadKeys = new Set<string>();

    try {
      account = await this.persistence.getAccount(emailAccountId);

      if (account === null) {
        return this.outcome(emailAccountId, 'SKIPPED', 'ACCOUNT_NOT_FOUND', null);
      }

      if (!account.enabled) {
        return this.outcome(emailAccountId, 'SKIPPED', 'ACCOUNT_DISABLED', null);
      }

      const fingerprint = imapFingerprint(account);
      await this.ensureAccountState(account, fingerprint);

      const now = this.options.now();
      const token = randomUUID();
      const acquired = await this.persistence.acquireLease(
        account.id,
        token,
        now,
        new Date(now.getTime() + this.options.leaseMs),
      );

      if (!acquired) {
        return this.outcome(emailAccountId, 'SKIPPED', 'LEASE_HELD', null);
      }

      leaseToken = token;

      // Reset cursors only after this execution owns the lease, so a live run
      // is never disturbed by another process observing a configuration change.
      const state = await this.persistence.getAccountState(account.id);

      if (state !== null && state.imapFingerprint !== fingerprint) {
        await this.persistence.resetFolders(account.id);
        await this.persistence.updateAccountState(account.id, {
          imapFingerprint: fingerprint,
          inboxFolderPath: null,
          sentFolderPath: null,
          inboxFolderFound: false,
          sentFolderFound: false,
        });
      }

      reader = await this.readerFactory.create(account);
      const folders = await reader.listFolders();
      const discovery = discoverMailboxFolders(folders);

      inboxFolderFound = discovery.inbox !== null;
      sentFolderFound = discovery.sent !== null;

      await this.persistence.updateAccountState(account.id, {
        inboxFolderPath: discovery.inbox?.path ?? null,
        sentFolderPath: discovery.sent?.path ?? null,
        inboxFolderFound,
        sentFolderFound,
      });

      if (discovery.inbox === null) {
        throw new MailboxSyncError(
          'INBOX_NOT_FOUND',
          'The mailbox has no selectable INBOX.',
        );
      }

      // Sent first: it is the safety-critical outbound history.
      if (discovery.sent !== null) {
        const sent = await this.syncFolder(
          account,
          token,
          fingerprint,
          reader,
          discovery.sent,
          'SENT',
        );
        imported += sent.imported;
        bodyUnavailable += sent.bodyUnavailable;
        for (const threadKey of sent.changedThreadKeys) {
          changedThreadKeys.add(threadKey);
        }
      }

      const inbox = await this.syncFolder(
        account,
        token,
        fingerprint,
        reader,
        discovery.inbox,
        'INBOX',
      );
      imported += inbox.imported;
      bodyUnavailable += inbox.bodyUnavailable;
      for (const threadKey of inbox.changedThreadKeys) {
        changedThreadKeys.add(threadKey);
      }

      // Reply linking and interpretation are part of this check, so the account
      // stays RUNNING until they finish. The processor catches its own errors;
      // a reply failure never fails the mailbox import.
      await this.processReplies(account.id);

      await this.persistence.completeAccount(
        account.id,
        token,
        imported,
        this.options.now(),
      );

      await this.refreshHistoryIndex(
        account.id,
        [...changedThreadKeys],
      );

      return {
        accountId: account.id,
        status: sentFolderFound ? 'COMPLETE' : 'PARTIAL',
        reason: null,
        failureCode: null,
        imported,
        bodyUnavailable,
        inboxFolderFound,
        sentFolderFound,
      };
    } catch (error) {
      const failureCode =
        error instanceof MailboxSyncError ? error.code : 'MAILBOX_SYNC_FAILED';

      if (account !== null && leaseToken !== null) {
        const failedAt = this.options.now();

        try {
          await this.persistence.failAccount(
            account.id,
            leaseToken,
            failureCode,
            imported,
            failedAt,
            new Date(failedAt.getTime() + retryDelayMs(failureCode)),
          );
        } catch {
          this.logger.warn(
            `Mailbox synchronization failure for account ${emailAccountId} could not be recorded.`,
          );
        }
      }

      // Only the safe code is logged; raw provider or database messages never are.
      this.logger.warn(
        `Mailbox synchronization for account ${emailAccountId} failed: ${failureCode}`,
      );

      return {
        accountId: emailAccountId,
        status: 'FAILED',
        reason: null,
        failureCode,
        imported,
        bodyUnavailable,
        inboxFolderFound,
        sentFolderFound,
      };
    } finally {
      if (reader !== null) {
        try {
          await reader.close();
        } catch {
          // Closing is best-effort; the connection is gone anyway.
        }
      }
    }
  }

  /**
   * Best-effort derived-index refresh. The authoritative messages and cursor
   * are already committed; an index failure must not turn a successful mailbox
   * run into a failure. A full rebuild remains available for recovery.
   */
  private async refreshHistoryIndex(
    emailAccountId: string,
    threadKeys: readonly string[],
  ): Promise<void> {
    if (this.historyIndex === undefined || threadKeys.length === 0) return;

    try {
      await this.historyIndex.indexThreads(emailAccountId, threadKeys);
    } catch {
      this.logger.warn(
        `Communication history index refresh failed for account ${emailAccountId}.`,
      );
    }
  }

  /**
   * Automatic reply processing after every successful synchronization. A
   * reply-processing failure never turns a successful mailbox import into a
   * failed one; the next synchronization retries the same pending messages.
   */
  private async processReplies(emailAccountId: string): Promise<void> {
    if (this.replyProcessor === undefined) return;

    try {
      await this.replyProcessor.processAccount(emailAccountId);
    } catch {
      this.logger.warn(
        `Reply processing after mailbox synchronization failed for account ${emailAccountId}.`,
      );
    }
  }

  private outcome(
    accountId: string,
    status: 'SKIPPED',
    reason: 'ACCOUNT_DISABLED' | 'ACCOUNT_NOT_FOUND' | 'LEASE_HELD',
    failureCode: null,
  ): MailboxAccountOutcome {
    return {
      accountId,
      status,
      reason,
      failureCode,
      imported: 0,
      bodyUnavailable: 0,
      inboxFolderFound: false,
      sentFolderFound: false,
    };
  }

  /**
   * Creates the account state lazily. Cursor resets for a changed IMAP
   * fingerprint happen only after this execution owns the lease.
   */
  private async ensureAccountState(
    account: MailboxAccountSnapshot,
    fingerprint: string,
  ): Promise<void> {
    const state = await this.persistence.getAccountState(account.id);

    if (state !== null) return;

    await this.persistence.createAccountState({
      emailAccountId: account.id,
      imapFingerprint: fingerprint,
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
    });
  }

  private async syncFolder(
    account: MailboxAccountSnapshot,
    leaseToken: string,
    fingerprint: string,
    reader: MailboxReader,
    folder: MailboxFolderDescriptor,
    role: MailboxFolderRole,
  ): Promise<FolderSyncResult> {
    const session = await reader.openFolder(folder.path);

    try {
      const uidValidity = session.uidValidity;
      const uidNext = BigInt(session.uidNext);
      const lastUidBoundary = uidNext > 0n ? uidNext - 1n : 0n;
      let state = await this.persistence.getFolderState(account.id, role);

      if (
        state === null ||
        state.uidValidity === null ||
        state.uidValidity !== uidValidity ||
        state.lastUid > lastUidBoundary
      ) {
        state = await this.persistence.saveFolderState({
          id: '',
          emailAccountId: account.id,
          role,
          path: folder.path,
          uidValidity,
          lastUid: 0n,
          uidNext,
          initialSyncCompleted: false,
          importedCount: 0,
          lastErrorCode: null,
          lastErrorAt: null,
        });
      } else if (state.path !== folder.path || state.uidNext !== uidNext) {
        state = await this.persistence.saveFolderState({
          ...state,
          path: folder.path,
          uidNext,
        });
      }

      if (state === null) {
        throw new MailboxSyncError(
          'MAILBOX_SYNC_FAILED',
          'The folder cursor could not be created.',
        );
      }

      if (lastUidBoundary === 0n) {
        if (!state.initialSyncCompleted) {
          const now = this.options.now();

          await this.persistence.commitChunk({
            accountId: account.id,
            leaseToken,
            now,
            leaseUntil: new Date(now.getTime() + this.options.leaseMs),
            imapFingerprint: fingerprint,
            role,
            uidValidity,
            expectedLastUid: 0n,
            newLastUid: 0n,
            uidNext,
            completed: true,
            messages: [],
          });
        }

        return {
          imported: 0,
          bodyUnavailable: 0,
          changedThreadKeys: new Set<string>(),
        };
      }

      let currentLastUid = state.lastUid;
      let imported = 0;
      let bodyUnavailable = 0;
      const changedThreadKeys = new Set<string>();

      while (currentLastUid < lastUidBoundary) {
        const chunkStart = Number(currentLastUid) + 1;
        const chunkEnd = Math.min(
          chunkStart + this.options.chunkSize - 1,
          Number(lastUidBoundary),
        );
        const metadata = await session.fetchMetadata(chunkStart, chunkEnd);
        const messages: MailboxMessageRecord[] = [];

        for (const raw of metadata) {
          const built = await this.buildMessage(
            account,
            session,
            role,
            folder.path,
            uidValidity,
            raw,
          );

          messages.push(built.record);
          changedThreadKeys.add(built.record.threadKey);
          if (built.bodyUnavailable) bodyUnavailable += 1;
        }

        const now = this.options.now();
        const committed = await this.persistence.commitChunk({
          accountId: account.id,
          leaseToken,
          now,
          leaseUntil: new Date(now.getTime() + this.options.leaseMs),
          imapFingerprint: fingerprint,
          role,
          uidValidity,
          expectedLastUid: currentLastUid,
          newLastUid: BigInt(chunkEnd),
          uidNext,
          completed: BigInt(chunkEnd) >= lastUidBoundary,
          messages,
        });

        imported += committed.inserted;
        currentLastUid = BigInt(chunkEnd);
      }

      return { imported, bodyUnavailable, changedThreadKeys };
    } finally {
      await session.close();
    }
  }

  private async buildMessage(
    account: MailboxAccountSnapshot,
    session: MailboxFolderSession,
    role: MailboxFolderRole,
    folderPath: string,
    uidValidity: bigint,
    raw: RawMailboxMessage,
  ): Promise<BuiltMessage> {
    const now = this.options.now();
    const sentAt = raw.envelope.date ?? raw.internalDate;
    const receivedAt = raw.internalDate ?? raw.envelope.date;
    const from = raw.envelope.from[0] ?? null;
    const fromAddress = from?.address ?? '';
    const to = normalizeParticipants(
      raw.envelope.to,
      this.options.maxParticipants,
    );
    const cc = normalizeParticipants(
      raw.envelope.cc,
      this.options.maxParticipants,
    );
    const replyTo = normalizeParticipants(
      raw.envelope.replyTo,
      this.options.maxParticipants,
    );
    const subject = normalizeSubject(
      raw.envelope.subject,
      this.options.maxSubjectChars,
    );
    const references = canonicalizeReferences(
      raw.references,
      this.options.maxReferences,
    );
    const inReplyTo = canonicalizeMessageId(raw.envelope.inReplyTo);
    const rfcMessageId = canonicalizeMessageId(raw.envelope.messageId);
    const identityKey = buildIdentityKey({
      messageId: rfcMessageId,
      fromAddress,
      toAddresses: to.map((participant) => participant.address),
      subject,
      sentAt,
      sizeBytes: raw.size,
      fallbackLocation: `${folderPath}:${uidValidity.toString()}:${raw.uid}`,
    });
    const threadKey = buildThreadKey(
      identityKey,
      rfcMessageId,
      inReplyTo,
      references,
    );
    const attachments = collectAttachmentMetadata(
      raw.bodyStructure,
      this.options.maxAttachments,
    );
    const textPart = selectTextPart(raw.bodyStructure);
    const bodyEligible =
      role === 'SENT' ||
      (receivedAt !== null && receivedAt >= this.lookbackCutoff(now));

    let bodyStatus: MailboxBodyStatus = 'SKIPPED';
    let bodyFormat: MailboxBodyFormat = 'NONE';
    let bodyCiphertext: Uint8Array | null = null;
    let bodyChars: number | null = null;
    let bodyTruncated = false;
    let bodyUnavailable = false;

    if (bodyEligible) {
      if (textPart === null) {
        bodyStatus = 'UNAVAILABLE';
        bodyUnavailable = true;
      } else {
        bodyFormat = textPart.format;

        // A failed download is fatal: the session is unhealthy and the chunk
        // must not advance. A missing part (null) is a per-message condition.
        const downloaded = await session.downloadTextPart(
          raw.uid,
          textPart.part,
        );

        if (downloaded === null) {
          bodyStatus = 'UNAVAILABLE';
          bodyUnavailable = true;
        } else {
          const converted =
            textPart.format === 'TEXT_HTML'
              ? htmlToText(downloaded.text)
              : downloaded.text;
          const bounded = truncateTextToUtf8Bytes(
            converted,
            this.options.maxBodyBytes,
          );
          const truncated = downloaded.truncated || bounded.truncated;

          bodyStatus = truncated ? 'TRUNCATED' : 'PARSED';
          bodyTruncated = truncated;
          bodyChars = bounded.text.length;

          if (bounded.text !== '') {
            try {
              bodyCiphertext = this.bodyCipher.encrypt(bounded.text);
            } catch {
              // Never fall back to plaintext.
              throw new MailboxSyncError(
                'CREDENTIAL_UNAVAILABLE',
                'Message-body encryption is unavailable.',
              );
            }
          }
        }
      }
    }

    const sizeBytes =
      raw.size === null
        ? null
        : Math.min(Math.max(raw.size, 0), 2_147_483_647);

    return {
      record: {
        emailAccountId: account.id,
        source: 'IMAP',
        direction: role === 'SENT' ? 'OUTBOUND' : 'INBOUND',
        identityKey,
        rfcMessageId,
        threadKey,
        inReplyTo,
        references,
        subject,
        fromName: from?.name ?? null,
        fromAddress,
        to,
        cc,
        replyTo,
        sentAt,
        receivedAt,
        folderRole: role,
        folderPath,
        uidValidity,
        uid: BigInt(raw.uid),
        sizeBytes,
        hasAttachments: attachments.length > 0,
        attachmentCount: attachments.length,
        attachments,
        bodyStatus,
        bodyFormat,
        bodyCiphertext,
        bodyChars,
        bodyTruncated,
        createdAt: now,
        updatedAt: now,
      },
      bodyUnavailable,
    };
  }

  private lookbackCutoff(now: Date): Date {
    const cutoff = new Date(now.getTime());
    cutoff.setUTCMonth(
      cutoff.getUTCMonth() - this.options.inboxBodyLookbackMonths,
    );
    return cutoff;
  }
}
