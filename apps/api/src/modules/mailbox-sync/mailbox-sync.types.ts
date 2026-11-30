/**
 * Shared vocabulary of mailbox acquisition.
 *
 * This module is deliberately independent of research, Stage 05 and semantic
 * communication analysis: it knows only mail accounts, folders and messages.
 */

export type MailboxSecurity = 'TLS' | 'STARTTLS';

export type MailboxSyncStatus = 'IDLE' | 'RUNNING' | 'FAILED';

export type MailboxFolderRole = 'INBOX' | 'SENT';

export type MailboxMessageSource = 'IMAP' | 'SMTP_SEND';

export type MailboxMessageDirection = 'INBOUND' | 'OUTBOUND';

export type MailboxBodyStatus =
  | 'PARSED'
  | 'TRUNCATED'
  | 'UNAVAILABLE'
  | 'SKIPPED';

export type MailboxBodyFormat = 'TEXT_PLAIN' | 'TEXT_HTML' | 'NONE';

/** One configured account as the acquisition ports need it. */
export type MailboxAccountSnapshot = {
  readonly id: string;
  readonly emailAddress: string;
  readonly enabled: boolean;
  readonly imapHost: string;
  readonly imapPort: number;
  readonly imapSecurity: MailboxSecurity;
  readonly imapUsername: string;
  readonly imapPasswordEncrypted: string;
};

export type MailboxFolderDescriptor = {
  readonly path: string;
  readonly name: string;
  readonly specialUse: string | null;
  readonly specialUseSource: string | null;
  readonly selectable: boolean;
};

export type MailboxFolderDiscovery = {
  readonly inbox: MailboxFolderDescriptor | null;
  readonly sent: MailboxFolderDescriptor | null;
};

export type MailboxParticipant = {
  readonly name: string | null;
  readonly address: string;
};

export type MailboxAttachmentMetadata = {
  readonly filename: string | null;
  readonly mimeType: string;
  readonly sizeBytes: number | null;
};

/**
 * Structural subset of an IMAP BODYSTRUCTURE node. `part` is the IMAP part
 * identifier (`1`, `1.2`, …); a single-part message has no part id in the
 * protocol and is addressed as `1`.
 */
export type MailboxBodyNode = {
  readonly part?: string;
  readonly type: string;
  readonly disposition?: string;
  readonly size?: number;
  readonly filename?: string;
  readonly childNodes?: readonly MailboxBodyNode[];
};

export type RawMailboxMessage = {
  readonly uid: number;
  readonly size: number | null;
  readonly internalDate: Date | null;
  readonly envelope: {
    readonly date: Date | null;
    readonly subject: string | null;
    readonly messageId: string | null;
    readonly inReplyTo: string | null;
    readonly from: readonly MailboxParticipant[];
    readonly to: readonly MailboxParticipant[];
    readonly cc: readonly MailboxParticipant[];
    readonly replyTo: readonly MailboxParticipant[];
  };
  readonly references: readonly string[];
  readonly bodyStructure: MailboxBodyNode | null;
};

export type MailboxTextPart = {
  readonly part: string;
  readonly format: Exclude<MailboxBodyFormat, 'NONE'>;
  readonly sizeBytes: number | null;
};

export type MailboxTextPartResult = {
  readonly text: string;
  readonly truncated: boolean;
};

/** One row of `mailbox_sync_accounts` with the lease fields included. */
export type MailboxAccountState = {
  emailAccountId: string;
  imapFingerprint: string;
  status: MailboxSyncStatus;
  inboxFolderPath: string | null;
  sentFolderPath: string | null;
  inboxFolderFound: boolean;
  sentFolderFound: boolean;
  lastAttemptAt: Date | null;
  lastSuccessAt: Date | null;
  nextAttemptAt: Date | null;
  failureCode: string | null;
  lastRunImported: number;
  leaseToken: string | null;
  leaseUntil: Date | null;
};

/** One row of `mailbox_sync_folders`. */
export type MailboxFolderState = {
  id: string;
  emailAccountId: string;
  role: MailboxFolderRole;
  path: string;
  uidValidity: bigint | null;
  lastUid: bigint;
  uidNext: bigint | null;
  initialSyncCompleted: boolean;
  importedCount: number;
  lastErrorCode: string | null;
  lastErrorAt: Date | null;
};

/** Aggregate direction counts for one account; never message content. */
export type MailboxMessageSummary = {
  readonly total: number;
  readonly inbound: number;
  readonly outbound: number;
};

/** One normalized row of `communication_messages`. */
export type MailboxMessageRecord = {
  emailAccountId: string;
  source: MailboxMessageSource;
  direction: MailboxMessageDirection;
  identityKey: string;
  rfcMessageId: string | null;
  threadKey: string;
  inReplyTo: string | null;
  references: string[];
  subject: string;
  fromName: string | null;
  fromAddress: string;
  to: MailboxParticipant[];
  cc: MailboxParticipant[];
  replyTo: MailboxParticipant[];
  sentAt: Date | null;
  receivedAt: Date | null;
  folderRole: MailboxFolderRole;
  folderPath: string;
  uidValidity: bigint;
  uid: bigint;
  sizeBytes: number | null;
  hasAttachments: boolean;
  attachmentCount: number;
  attachments: MailboxAttachmentMetadata[];
  bodyStatus: MailboxBodyStatus;
  bodyFormat: MailboxBodyFormat;
  bodyCiphertext: Uint8Array | null;
  bodyChars: number | null;
  bodyTruncated: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type MailboxChunkCommit = {
  accountId: string;
  leaseToken: string;
  now: Date;
  leaseUntil: Date;
  imapFingerprint: string;
  role: MailboxFolderRole;
  uidValidity: bigint;
  expectedLastUid: bigint;
  newLastUid: bigint;
  uidNext: bigint;
  completed: boolean;
  messages: readonly MailboxMessageRecord[];
};

export type MailboxChunkCommitResult = {
  readonly inserted: number;
};

export type MailboxAccountSyncStatus = 'COMPLETE' | 'PARTIAL' | 'SKIPPED' | 'FAILED';

export type MailboxSkipReason =
  | 'ACCOUNT_DISABLED'
  | 'ACCOUNT_NOT_FOUND'
  | 'LEASE_HELD';

export type MailboxAccountOutcome = {
  readonly accountId: string;
  readonly status: MailboxAccountSyncStatus;
  readonly reason: MailboxSkipReason | null;
  readonly failureCode: string | null;
  readonly imported: number;
  readonly bodyUnavailable: number;
  readonly inboxFolderFound: boolean;
  readonly sentFolderFound: boolean;
};

/**
 * Read-only coverage projection for a consumer that must decide whether the
 * synchronized history is complete enough to act on (SDR-012 first contact).
 * Counts, flags and safe codes only: no subject, participant or body.
 */
export type MailboxAccountCoverage = {
  readonly emailAccountId: string;
  readonly emailAddress: string;
  readonly enabled: boolean;
  readonly status: MailboxSyncStatus | 'NOT_SYNCED';
  readonly sentFolderFound: boolean;
  readonly sentInitialSyncCompleted: boolean;
  readonly lastSuccessAt: Date | null;
  readonly failureCode: string | null;
};

export type MailboxSyncOptions = {
  /** Accepted product decision: 24 months for Inbox bodies. */
  readonly inboxBodyLookbackMonths: number;
  /** UIDs fetched and persisted in one atomic batch. */
  readonly chunkSize: number;
  /** Upper bound for one decoded text body. */
  readonly maxBodyBytes: number;
  /** Lease duration; each committed chunk renews it. */
  readonly leaseMs: number;
  readonly maxAttachments: number;
  readonly maxReferences: number;
  readonly maxParticipants: number;
  readonly maxSubjectChars: number;
  readonly now: () => Date;
};
