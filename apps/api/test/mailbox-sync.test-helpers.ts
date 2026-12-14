import { Buffer } from 'node:buffer';

import type { CommunicationHistoryIndexPort } from '../src/modules/communication-history/communication-history.index.service.js';
import type { CommunicationReplyProcessor } from '../src/modules/communication-history/communication-reply.service.js';
import { MailboxContentCipher } from '../src/modules/platform/crypto/mailbox-content-cipher.js';
import { imapFingerprint } from '../src/modules/mailbox-sync/mailbox-account.js';
import { MailboxSyncError } from '../src/modules/mailbox-sync/mailbox-sync.errors.js';
import { MAILBOX_SYNC_FREQUENCY_KEY } from '../src/modules/mailbox-sync/mailbox-sync.schedule.js';
import type { MailboxPersistence } from '../src/modules/mailbox-sync/mailbox-sync.persistence.js';
import type {
  MailboxFolderSession,
  MailboxReader,
  MailboxReaderFactory,
} from '../src/modules/mailbox-sync/mailbox-sync.reader.js';
import { MailboxSyncService } from '../src/modules/mailbox-sync/mailbox-sync.service.js';
import type {
  MailboxAccountSnapshot,
  MailboxAccountState,
  MailboxAttachmentMetadata,
  MailboxBodyNode,
  MailboxChunkCommit,
  MailboxChunkCommitResult,
  MailboxFolderDescriptor,
  MailboxFolderRole,
  MailboxFolderState,
  MailboxMessageRecord,
  MailboxMessageSummary,
  MailboxParticipant,
  MailboxSyncOptions,
  RawMailboxMessage,
} from '../src/modules/mailbox-sync/mailbox-sync.types.js';

/** Synthetic AES key; no real credential or provider key is involved. */
export const TEST_CIPHER_KEY = Buffer.alloc(32, 7);

export function testCipher(): MailboxContentCipher {
  return new MailboxContentCipher(TEST_CIPHER_KEY);
}

export function testOptions(
  overrides: Partial<MailboxSyncOptions> = {},
): MailboxSyncOptions {
  return {
    inboxBodyLookbackMonths: 24,
    chunkSize: 2,
    maxBodyBytes: 512 * 1024,
    leaseMs: 60_000,
    maxAttachments: 50,
    maxReferences: 20,
    maxParticipants: 50,
    maxSubjectChars: 2_000,
    now: () => new Date('2026-11-28T12:00:00.000Z'),
    ...overrides,
  };
}

export function syntheticAccount(
  id: string,
  overrides: Partial<MailboxAccountSnapshot> = {},
): MailboxAccountSnapshot {
  return {
    id,
    emailAddress: `${id}@example.test`,
    enabled: true,
    imapHost: 'imap.example.test',
    imapPort: 993,
    imapSecurity: 'TLS',
    imapUsername: `${id}-user`,
    imapPasswordEncrypted: 'v1.synthetic-ciphertext',
    ...overrides,
  };
}

function cloneParticipant(participant: MailboxParticipant): MailboxParticipant {
  return { name: participant.name, address: participant.address };
}

function cloneAttachment(
  attachment: MailboxAttachmentMetadata,
): MailboxAttachmentMetadata {
  return { ...attachment };
}

function cloneMessage(message: MailboxMessageRecord): MailboxMessageRecord {
  return {
    ...message,
    references: [...message.references],
    to: message.to.map(cloneParticipant),
    cc: message.cc.map(cloneParticipant),
    replyTo: message.replyTo.map(cloneParticipant),
    attachments: message.attachments.map(cloneAttachment),
    bodyCiphertext:
      message.bodyCiphertext === null
        ? null
        : new Uint8Array(message.bodyCiphertext),
    sentAt: message.sentAt === null ? null : new Date(message.sentAt),
    receivedAt:
      message.receivedAt === null ? null : new Date(message.receivedAt),
    createdAt: new Date(message.createdAt),
    updatedAt: new Date(message.updatedAt),
  };
}

function cloneAccountState(state: MailboxAccountState): MailboxAccountState {
  return {
    ...state,
    lastAttemptAt:
      state.lastAttemptAt === null ? null : new Date(state.lastAttemptAt),
    lastSuccessAt:
      state.lastSuccessAt === null ? null : new Date(state.lastSuccessAt),
    nextAttemptAt:
      state.nextAttemptAt === null ? null : new Date(state.nextAttemptAt),
    leaseUntil: state.leaseUntil === null ? null : new Date(state.leaseUntil),
  };
}

function cloneFolderState(state: MailboxFolderState): MailboxFolderState {
  return {
    ...state,
    lastErrorAt:
      state.lastErrorAt === null ? null : new Date(state.lastErrorAt),
  };
}

function messageKey(accountId: string, identityKey: string): string {
  return `${accountId}\u0000${identityKey}`;
}

function folderKey(accountId: string, role: MailboxFolderRole): string {
  return `${accountId}\u0000${role}`;
}

/**
 * In-memory persistence with the same guard and atomicity contract as the
 * Prisma adapter. A commit snapshots messages and cursors and restores them if
 * any guard or write fails, so the tests can prove that a failed batch never
 * advances the cursor.
 */
export class InMemoryMailboxPersistence implements MailboxPersistence {
  private readonly accounts = new Map<string, MailboxAccountSnapshot>();
  private readonly accountStates = new Map<string, MailboxAccountState>();
  private readonly folderStates = new Map<string, MailboxFolderState>();
  private readonly messages = new Map<string, MailboxMessageRecord>();
  private sequence = 0;

  public commitCalls = 0;
  public failNextCommit: MailboxSyncError | null = null;

  seedAccount(account: MailboxAccountSnapshot): void {
    this.accounts.set(account.id, { ...account });
  }

  seedMessage(message: MailboxMessageRecord): void {
    this.messages.set(
      messageKey(message.emailAccountId, message.identityKey),
      cloneMessage(message),
    );
  }

  setAccountEnabled(id: string, enabled: boolean): void {
    const account = this.accounts.get(id);
    if (account !== undefined) this.accounts.set(id, { ...account, enabled });
  }

  setImapHost(id: string, imapHost: string): void {
    const account = this.accounts.get(id);
    if (account !== undefined) this.accounts.set(id, { ...account, imapHost });
  }

  messagesFor(accountId: string): MailboxMessageRecord[] {
    return [...this.messages.values()]
      .filter((message) => message.emailAccountId === accountId)
      .sort((left, right) => Number(left.uid - right.uid))
      .map(cloneMessage);
  }

  async listEnabledAccounts(): Promise<MailboxAccountSnapshot[]> {
    return [...this.accounts.values()]
      .filter((account) => account.enabled)
      .map((account) => ({ ...account }));
  }

  async getAccount(id: string): Promise<MailboxAccountSnapshot | null> {
    const account = this.accounts.get(id);
    return account === undefined ? null : { ...account };
  }

  async getAccountState(id: string): Promise<MailboxAccountState | null> {
    const state = this.accountStates.get(id);
    return state === undefined ? null : cloneAccountState(state);
  }

  async createAccountState(state: MailboxAccountState): Promise<void> {
    if (this.accountStates.has(state.emailAccountId)) return;
    this.accountStates.set(state.emailAccountId, cloneAccountState(state));
  }

  async updateAccountState(
    id: string,
    patch: Partial<MailboxAccountState>,
  ): Promise<void> {
    const state = this.accountStates.get(id);
    if (state === undefined) return;

    this.accountStates.set(
      id,
      cloneAccountState({ ...state, ...patch, emailAccountId: id }),
    );
  }

  async resetFolders(id: string): Promise<void> {
    for (const key of [...this.folderStates.keys()]) {
      if (key.startsWith(`${id}\u0000`)) this.folderStates.delete(key);
    }
  }

  async getFolderState(
    id: string,
    role: MailboxFolderRole,
  ): Promise<MailboxFolderState | null> {
    const state = this.folderStates.get(folderKey(id, role));
    return state === undefined ? null : cloneFolderState(state);
  }

  async listFolderStates(id: string): Promise<MailboxFolderState[]> {
    return [...this.folderStates.entries()]
      .filter(([key]) => key.startsWith(`${id}\u0000`))
      .map(([, state]) => cloneFolderState(state))
      .sort((left, right) => left.role.localeCompare(right.role));
  }

  async getMessageSummary(id: string): Promise<MailboxMessageSummary> {
    const messages = this.messagesFor(id);
    const inbound = messages.filter(
      (message) => message.direction === 'INBOUND',
    ).length;
    const outbound = messages.filter(
      (message) => message.direction === 'OUTBOUND',
    ).length;

    return { total: messages.length, inbound, outbound };
  }

  async saveFolderState(
    state: MailboxFolderState,
  ): Promise<MailboxFolderState> {
    const key = folderKey(state.emailAccountId, state.role);
    const existing = this.folderStates.get(key);
    const id = state.id === '' ? `folder-${++this.sequence}` : state.id;

    const stored = cloneFolderState({
      ...state,
      id: existing?.id ?? id,
    });
    this.folderStates.set(key, stored);

    return cloneFolderState(stored);
  }

  async acquireLease(
    id: string,
    token: string,
    now: Date,
    leaseUntil: Date,
  ): Promise<boolean> {
    const state = this.accountStates.get(id);
    if (state === undefined) {
      throw new MailboxSyncError(
        'MAILBOX_SYNC_FAILED',
        'Mailbox synchronization state is missing.',
      );
    }

    if (
      state.leaseToken !== null &&
      state.leaseUntil !== null &&
      state.leaseUntil.getTime() > now.getTime()
    ) {
      return false;
    }

    this.accountStates.set(id, {
      ...state,
      status: 'RUNNING',
      leaseToken: token,
      leaseUntil: new Date(leaseUntil),
      lastAttemptAt: new Date(now),
      failureCode: null,
      lastRunImported: 0,
    });

    return true;
  }

  async commitChunk(
    input: MailboxChunkCommit,
  ): Promise<MailboxChunkCommitResult> {
    this.commitCalls += 1;

    if (this.failNextCommit !== null) {
      const error = this.failNextCommit;
      this.failNextCommit = null;
      throw error;
    }

    const account = this.accounts.get(input.accountId);
    if (account === undefined || !account.enabled) {
      throw new MailboxSyncError(
        'ACCOUNT_DISABLED',
        'The email account is no longer enabled.',
      );
    }

    if (imapFingerprint(account) !== input.imapFingerprint) {
      throw new MailboxSyncError(
        'CONFIGURATION_CHANGED',
        'The IMAP configuration changed during synchronization.',
      );
    }

    const state = this.accountStates.get(input.accountId);
    if (
      state === undefined ||
      state.leaseToken !== input.leaseToken ||
      state.leaseUntil === null ||
      state.leaseUntil.getTime() <= input.now.getTime()
    ) {
      throw new MailboxSyncError(
        'EXECUTION_LOST',
        'This synchronization no longer owns the account lease.',
      );
    }

    const key = folderKey(input.accountId, input.role);
    const folder = this.folderStates.get(key);
    if (
      folder === undefined ||
      folder.uidValidity === null ||
      folder.uidValidity !== input.uidValidity ||
      folder.lastUid !== input.expectedLastUid
    ) {
      throw new MailboxSyncError(
        'CURSOR_CONFLICT',
        'The folder cursor changed during synchronization.',
      );
    }

    const snapshotMessages = new Map(
      [...this.messages].map(([messageKeyValue, message]) => [
        messageKeyValue,
        cloneMessage(message),
      ]),
    );
    const snapshotFolder = cloneFolderState(folder);
    const snapshotState = cloneAccountState(state);

    try {
      let inserted = 0;

      for (const message of input.messages) {
        const key = messageKey(message.emailAccountId, message.identityKey);
        if (this.messages.has(key)) continue;
        this.messages.set(key, cloneMessage(message));
        inserted += 1;
      }

      this.folderStates.set(key, {
        ...folder,
        path: folder.path,
        uidValidity: input.uidValidity,
        lastUid: input.newLastUid,
        uidNext: input.uidNext,
        initialSyncCompleted: input.completed,
        importedCount: folder.importedCount + inserted,
        lastErrorCode: null,
        lastErrorAt: null,
      });

      this.accountStates.set(input.accountId, {
        ...state,
        leaseUntil: new Date(input.leaseUntil),
        lastRunImported: state.lastRunImported + inserted,
      });

      return { inserted };
    } catch (error) {
      this.messages.clear();
      for (const [messageKeyValue, message] of snapshotMessages) {
        this.messages.set(messageKeyValue, message);
      }
      this.folderStates.set(key, snapshotFolder);
      this.accountStates.set(input.accountId, snapshotState);
      throw error;
    }
  }

  async completeAccount(
    id: string,
    token: string,
    imported: number,
    now: Date,
  ): Promise<void> {
    const state = this.accountStates.get(id);
    if (state === undefined || state.leaseToken !== token) return;

    this.accountStates.set(id, {
      ...state,
      status: 'IDLE',
      leaseToken: null,
      leaseUntil: null,
      lastSuccessAt: new Date(now),
      failureCode: null,
      nextAttemptAt: null,
      lastRunImported: imported,
    });
  }

  async failAccount(
    id: string,
    token: string,
    failureCode: string,
    imported: number,
    now: Date,
    nextAttemptAt: Date | null,
  ): Promise<void> {
    const state = this.accountStates.get(id);
    if (state === undefined || state.leaseToken !== token) return;

    this.accountStates.set(id, {
      ...state,
      status: 'FAILED',
      leaseToken: null,
      leaseUntil: null,
      failureCode,
      nextAttemptAt:
        nextAttemptAt === null ? null : new Date(nextAttemptAt),
      lastRunImported: imported,
      lastAttemptAt: new Date(now),
    });
  }
}

export type FakeBodyPart = {
  text: string;
  truncated?: boolean;
  /** Simulates a missing/undownloadable part: the reader returns null. */
  missing?: boolean;
  /** Simulates a connection failure during the download. */
  throwConnection?: boolean;
};

export type FakeMessage = {
  uid: number;
  size: number | null;
  internalDate: Date | null;
  envelope: RawMailboxMessage['envelope'];
  references: string[];
  bodyStructure: MailboxBodyNode | null;
  textParts: Map<string, FakeBodyPart>;
};

export type FakeFolder = {
  path: string;
  name: string;
  specialUse: string | null;
  specialUseSource: string | null;
  selectable: boolean;
  uidValidity: bigint;
  uidNext: number;
  messages: FakeMessage[];
};

export type MessageInput = {
  uid: number;
  messageId?: string | null;
  subject?: string;
  from?: MailboxParticipant;
  to?: readonly MailboxParticipant[];
  cc?: readonly MailboxParticipant[];
  date?: Date | null;
  internalDate?: Date | null;
  size?: number;
  references?: readonly string[];
  inReplyTo?: string | null;
  text?: string;
  html?: string;
  attachments?: readonly MailboxAttachmentMetadata[];
  textPart?: Partial<FakeBodyPart>;
  htmlPart?: Partial<FakeBodyPart>;
  noText?: boolean;
};

function defaultDate(uid: number): Date {
  return new Date(Date.UTC(2026, 10, 20, 10, 0, uid % 60));
}

/** Builds one synthetic message and its BODYSTRUCTURE/body-part map. */
export function fakeMessage(input: MessageInput): FakeMessage {
  const date = input.date === undefined ? defaultDate(input.uid) : input.date;
  const textParts = new Map<string, FakeBodyPart>();
  const attachments = input.attachments ?? [];
  const text = input.text;
  const html = input.html;

  let bodyStructure: MailboxBodyNode | null;

  if (input.noText === true || (text === undefined && html === undefined)) {
    bodyStructure = attachments[0]
      ? {
          part: '1',
          type: attachments[0].mimeType,
          disposition: 'attachment',
          size: attachments[0].sizeBytes ?? undefined,
          filename: attachments[0].filename ?? undefined,
        }
      : {
          part: '1',
          type: 'application/pdf',
          disposition: 'attachment',
          filename: 'unavailable.pdf',
        };
  } else if (attachments.length > 0) {
    bodyStructure = {
      type: 'multipart/mixed',
      childNodes: [
        {
          part: '1',
          type: html !== undefined && text === undefined ? 'text/html' : 'text/plain',
          size: 128,
        },
        ...attachments.map((attachment, index) => ({
          part: String(index + 2),
          type: attachment.mimeType,
          disposition: 'attachment',
          size: attachment.sizeBytes ?? undefined,
          filename: attachment.filename ?? undefined,
        })),
      ],
    };

    if (html !== undefined && text === undefined) {
      textParts.set('1', { text: html, ...input.htmlPart });
    } else {
      textParts.set('1', { text: text ?? '', ...input.textPart });
    }
  } else if (text !== undefined && html !== undefined) {
    bodyStructure = {
      type: 'multipart/alternative',
      childNodes: [
        { part: '1', type: 'text/plain', size: text.length },
        { part: '2', type: 'text/html', size: html.length },
      ],
    };
    textParts.set('1', { text, ...input.textPart });
    textParts.set('2', { text: html, ...input.htmlPart });
  } else if (html !== undefined) {
    bodyStructure = {
      part: '1',
      type: 'text/html',
      size: html.length,
    };
    textParts.set('1', { text: html, ...input.htmlPart });
  } else {
    bodyStructure = {
      part: '1',
      type: 'text/plain',
      size: (text ?? '').length,
    };
    textParts.set('1', { text: text ?? '', ...input.textPart });
  }

  const from = input.from ?? {
    name: 'Synthetic Sales',
    address: 'sales@example.test',
  };
  const to = [...(input.to ?? [{ name: null, address: 'buyer@example.test' }])];

  return {
    uid: input.uid,
    size: input.size ?? 1024,
    internalDate:
      input.internalDate === undefined ? date : input.internalDate,
    envelope: {
      date,
      subject: input.subject ?? `Synthetic message ${input.uid}`,
      messageId:
        input.messageId === undefined
          ? `<msg-${input.uid}@example.test>`
          : input.messageId,
      inReplyTo: input.inReplyTo ?? null,
      from: [from],
      to,
      cc: [...(input.cc ?? [])],
      replyTo: [],
    },
    references: [...(input.references ?? [])],
    bodyStructure,
    textParts,
  };
}

export function fakeFolder(
  path: string,
  role: 'INBOX' | 'SENT',
  messages: readonly FakeMessage[],
  overrides: Partial<Omit<FakeFolder, 'messages'>> = {},
): FakeFolder {
  const isInbox = role === 'INBOX';

  return {
    path,
    name: isInbox ? 'INBOX' : 'Sent',
    specialUse: isInbox ? '\\Inbox' : '\\Sent',
    specialUseSource: isInbox ? 'name' : 'extension',
    selectable: true,
    uidValidity: BigInt(isInbox ? 9001 : 9002),
    uidNext:
      messages.reduce((highest, message) => Math.max(highest, message.uid), 0) +
      1,
    messages: [...messages],
    ...overrides,
  };
}

export class FakeMailboxReader implements MailboxReader {
  public readonly fetchCalls: Array<{
    path: string;
    fromUid: number;
    toUid: number;
  }> = [];
  public readonly downloads: Array<{ uid: number; part: string }> = [];
  public closeCalls = 0;
  public onFetch:
    | ((path: string, fromUid: number, toUid: number) => void)
    | undefined;
  public failOnFetch:
    | ((path: string, fromUid: number, toUid: number) => MailboxSyncError | null)
    | undefined;

  constructor(public folders: FakeFolder[]) {}

  async listFolders(): Promise<MailboxFolderDescriptor[]> {
    return this.folders.map((folder) => ({
      path: folder.path,
      name: folder.name,
      specialUse: folder.specialUse,
      specialUseSource: folder.specialUseSource,
      selectable: folder.selectable,
    }));
  }

  async openFolder(path: string): Promise<MailboxFolderSession> {
    const folder = this.folders.find((candidate) => candidate.path === path);

    if (folder === undefined) {
      throw new MailboxSyncError(
        'MAILBOX_SYNC_FAILED',
        'The requested folder does not exist.',
      );
    }

    return new FakeMailboxFolderSession(this, folder);
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
  }
}

class FakeMailboxFolderSession implements MailboxFolderSession {
  constructor(
    private readonly reader: FakeMailboxReader,
    private readonly folder: FakeFolder,
  ) {}

  get uidValidity(): bigint {
    return this.folder.uidValidity;
  }

  get uidNext(): number {
    return this.folder.uidNext;
  }

  get exists(): number {
    return this.folder.messages.length;
  }

  async fetchMetadata(
    fromUid: number,
    toUid: number,
  ): Promise<RawMailboxMessage[]> {
    this.reader.fetchCalls.push({
      path: this.folder.path,
      fromUid,
      toUid,
    });
    this.reader.onFetch?.(this.folder.path, fromUid, toUid);

    const failure = this.reader.failOnFetch?.(
      this.folder.path,
      fromUid,
      toUid,
    );
    if (failure !== null && failure !== undefined) throw failure;

    return this.folder.messages
      .filter((message) => message.uid >= fromUid && message.uid <= toUid)
      .sort((left, right) => left.uid - right.uid)
      .map((message) => ({
        uid: message.uid,
        size: message.size,
        internalDate: message.internalDate,
        envelope: message.envelope,
        references: message.references,
        bodyStructure: message.bodyStructure,
      }));
  }

  async downloadTextPart(
    uid: number,
    part: string,
  ): Promise<{ text: string; truncated: boolean } | null> {
    this.reader.downloads.push({ uid, part });

    const message = this.folder.messages.find(
      (candidate) => candidate.uid === uid,
    );
    const bodyPart = message?.textParts.get(part);

    if (bodyPart === undefined || bodyPart.missing === true) return null;
    if (bodyPart.throwConnection === true) {
      throw new MailboxSyncError(
        'CONNECTION_FAILED',
        'Synthetic body download failure.',
      );
    }

    return {
      text: bodyPart.text,
      truncated: bodyPart.truncated === true,
    };
  }

  async close(): Promise<void> {
    // Releasing the fake lock has no side effect.
  }
}

export class FakeMailboxReaderFactory implements MailboxReaderFactory {
  private readonly readers = new Map<string, FakeMailboxReader>();
  public readonly createCalls: string[] = [];
  public failWith: MailboxSyncError | null = null;

  add(accountId: string, reader: FakeMailboxReader): void {
    this.readers.set(accountId, reader);
  }

  async create(account: MailboxAccountSnapshot): Promise<MailboxReader> {
    this.createCalls.push(account.id);

    if (this.failWith !== null) throw this.failWith;

    const reader = this.readers.get(account.id);

    if (reader === undefined) {
      throw new MailboxSyncError(
        'CONNECTION_FAILED',
        'No synthetic reader is configured for this account.',
      );
    }

    return reader;
  }
}

/** Settings stub for scheduler/status tests; only the sync frequency key is read. */
export class FakeSettingsService {
  constructor(public perDay = 2) {}

  async getNumber(key: string): Promise<number> {
    if (key !== MAILBOX_SYNC_FREQUENCY_KEY) {
      throw new Error(`Unexpected setting key in test: ${key}`);
    }

    return this.perDay;
  }
}

export function syncService(
  persistence: InMemoryMailboxPersistence,
  readers: FakeMailboxReaderFactory,
  options: MailboxSyncOptions = testOptions(),
  historyIndex?: CommunicationHistoryIndexPort,
  replyProcessor?: CommunicationReplyProcessor,
): MailboxSyncService {
  return new MailboxSyncService(
    persistence,
    readers,
    testCipher(),
    options,
    historyIndex,
    replyProcessor,
  );
}
