import type {
  MailboxAccountSnapshot,
  MailboxFolderDescriptor,
  MailboxTextPartResult,
  RawMailboxMessage,
} from './mailbox-sync.types.js';

/**
 * Read-only acquisition port. The production adapter uses ImapFlow; tests
 * substitute fully synthetic readers. Nothing in this interface can write to a
 * mailbox.
 */
export interface MailboxFolderSession {
  /** IMAP UIDVALIDITY of the selected mailbox generation. */
  readonly uidValidity: bigint;
  /** Predicted next UID from the SELECT/EXAMINE response. */
  readonly uidNext: number;
  /** Number of messages present in the folder at open time. */
  readonly exists: number;

  /** Metadata for existing UIDs in the inclusive range; gaps are omitted. */
  fetchMetadata(
    fromUid: number,
    toUid: number,
  ): Promise<RawMailboxMessage[]>;

  /**
   * Downloads and decodes one text body part. Returns null when the part is
   * gone or has no content. Attachment parts are never requested by callers.
   */
  downloadTextPart(
    uid: number,
    part: string,
  ): Promise<MailboxTextPartResult | null>;

  close(): Promise<void>;
}

export interface MailboxReader {
  listFolders(): Promise<MailboxFolderDescriptor[]>;
  openFolder(path: string): Promise<MailboxFolderSession>;
  close(): Promise<void>;
}

export interface MailboxReaderFactory {
  create(account: MailboxAccountSnapshot): Promise<MailboxReader>;
}
