import { Injectable } from '@nestjs/common';
import { Buffer } from 'node:buffer';
import {
  ImapFlow,
  type FetchMessageObject,
  type ListResponse,
  type MailboxLockObject,
  type MessageAddressObject,
  type MessageStructureObject,
} from 'imapflow';

import {
  decryptCredential,
  readEncryptionKey,
} from '../platform/crypto/credential-encryption.js';
import {
  CONNECTION_VERIFICATION_TIMEOUTS,
  isAllowedMailPort,
} from '../email-accounts/email-connection.constants.js';
import { withConnectionTimeout } from '../email-accounts/email-connection-errors.js';
import {
  type MailDestinationResolver,
  type ResolvedMailDestination,
} from '../platform/mail/mail-destination.js';
import { MailboxSyncError, toMailboxFailureCode } from './mailbox-sync.errors.js';
import type {
  MailboxAccountSnapshot,
  MailboxBodyNode,
  MailboxFolderDescriptor,
  MailboxParticipant,
  MailboxTextPartResult,
  RawMailboxMessage,
} from './mailbox-sync.types.js';
import type {
  MailboxFolderSession,
  MailboxReader,
  MailboxReaderFactory,
} from './mailbox-sync.reader.js';

const READER_TIMEOUTS = {
  connectionMs: CONNECTION_VERIFICATION_TIMEOUTS.connectionMs,
  greetingMs: CONNECTION_VERIFICATION_TIMEOUTS.greetingMs,
  socketMs: CONNECTION_VERIFICATION_TIMEOUTS.socketMs,
  overallMs: 30_000,
  dnsLookupMs: CONNECTION_VERIFICATION_TIMEOUTS.dnsLookupMs,
} as const;

function toDate(value: Date | string | undefined): Date | null {
  if (value === undefined) return null;

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function mapAddresses(
  addresses: readonly MessageAddressObject[] | undefined,
): MailboxParticipant[] {
  if (addresses === undefined) return [];

  return addresses
    .map((entry) => ({
      name:
        typeof entry.name === 'string' && entry.name.trim() !== ''
          ? entry.name.trim()
          : null,
      address: typeof entry.address === 'string' ? entry.address.trim() : '',
    }))
    .filter((entry) => entry.address !== '');
}

function extractMessageIds(value: string): string[] {
  const bracketed = [...value.matchAll(/<([^<>]+)>/g)]
    .map((match) => match[1]?.trim() ?? '')
    .filter((entry) => entry !== '');

  if (bracketed.length > 0) return bracketed;

  return value
    .split(/\s+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
}

/**
 * Extracts `References` from the small raw header block requested in the fetch.
 * Header folding is undone before the value is read.
 */
export function parseReferencesHeader(
  headers: Buffer | undefined,
): string[] {
  if (headers === undefined) return [];

  const unfolded = headers.toString('utf8').replace(/\r?\n[ \t]+/g, ' ');
  const values: string[] = [];

  for (const line of unfolded.split(/\r?\n/)) {
    const match = /^references\s*:\s*(.*)$/i.exec(line);
    if (match !== null) values.push(...extractMessageIds(match[1] ?? ''));
  }

  return values;
}

function mapBodyStructure(
  node: MessageStructureObject | undefined,
): MailboxBodyNode | null {
  if (node === undefined) return null;

  const filename =
    node.dispositionParameters?.['filename'] ?? node.parameters?.['name'];

  return {
    part: node.part,
    type: node.type,
    disposition: node.disposition,
    size: node.size,
    filename,
    childNodes: node.childNodes?.map(mapBodyStructure).filter(
      (child): child is MailboxBodyNode => child !== null,
    ),
  };
}

function toRawMessage(message: FetchMessageObject): RawMailboxMessage {
  const envelope = message.envelope;

  return {
    uid: message.uid,
    size: typeof message.size === 'number' ? message.size : null,
    internalDate: toDate(message.internalDate),
    envelope: {
      date: toDate(envelope?.date),
      subject:
        typeof envelope?.subject === 'string' ? envelope.subject : null,
      messageId:
        typeof envelope?.messageId === 'string' ? envelope.messageId : null,
      inReplyTo:
        typeof envelope?.inReplyTo === 'string' ? envelope.inReplyTo : null,
      from: mapAddresses(envelope?.from),
      to: mapAddresses(envelope?.to),
      cc: mapAddresses(envelope?.cc),
      replyTo: mapAddresses(envelope?.replyTo),
    },
    references: parseReferencesHeader(message.headers),
    bodyStructure: mapBodyStructure(message.bodyStructure),
  };
}

class ImapMailboxFolderSession implements MailboxFolderSession {
  constructor(
    private readonly client: ImapFlow,
    private readonly lock: MailboxLockObject,
    readonly uidValidity: bigint,
    readonly uidNext: number,
    readonly exists: number,
    private readonly maxBodyBytes: number,
  ) {}

  async fetchMetadata(
    fromUid: number,
    toUid: number,
  ): Promise<RawMailboxMessage[]> {
    if (fromUid > toUid) return [];

    try {
      const messages = await this.client.fetchAll(
        `${fromUid}:${toUid}`,
        {
          uid: true,
          envelope: true,
          internalDate: true,
          bodyStructure: true,
          size: true,
          headers: ['references'],
        },
        { uid: true },
      );

      return messages.map(toRawMessage);
    } catch (error) {
      throw new MailboxSyncError(
        toMailboxFailureCode(error),
        'Mailbox metadata fetch failed.',
      );
    }
  }

  async downloadTextPart(
    uid: number,
    part: string,
  ): Promise<MailboxTextPartResult | null> {
    try {
      const download = await this.client.download(uid, part, {
        uid: true,
        decodeText: true,
        maxBytes: this.maxBodyBytes,
      });

      if (download.content === undefined) return null;

      const chunks: Buffer[] = [];
      let bytes = 0;
      let truncated = false;

      for await (const chunk of download.content) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        const remaining = this.maxBodyBytes - bytes;

        if (buffer.length > remaining) {
          if (remaining > 0) chunks.push(buffer.subarray(0, remaining));
          bytes += Math.max(0, remaining);
          truncated = true;
          break;
        }

        chunks.push(buffer);
        bytes += buffer.length;
      }

      return {
        text: Buffer.concat(chunks).toString('utf8'),
        truncated,
      };
    } catch (error) {
      throw new MailboxSyncError(
        toMailboxFailureCode(error),
        'Mailbox body download failed.',
      );
    }
  }

  async close(): Promise<void> {
    try {
      this.lock.release();
    } catch {
      // Releasing an already-released lock is harmless.
    }
  }
}

export class ImapMailboxReader implements MailboxReader {
  constructor(
    private readonly client: ImapFlow,
    private readonly maxBodyBytes: number,
  ) {}

  async listFolders(): Promise<MailboxFolderDescriptor[]> {
    try {
      const folders = await this.client.list();
      return folders.map((folder: ListResponse) => ({
        path: folder.path,
        name: folder.name,
        specialUse: folder.specialUse ?? null,
        specialUseSource: folder.specialUseSource ?? null,
        selectable: !folder.flags.has('\\Noselect'),
      }));
    } catch (error) {
      throw new MailboxSyncError(
        toMailboxFailureCode(error),
        'Mailbox folder discovery failed.',
      );
    }
  }

  async openFolder(path: string): Promise<MailboxFolderSession> {
    let lock: MailboxLockObject | null = null;

    try {
      lock = await this.client.getMailboxLock(path, {
        readOnly: true,
        acquireTimeout: 15_000,
      });

      const mailbox = this.client.mailbox;

      if (!mailbox) {
        throw new MailboxSyncError(
          'MAILBOX_SYNC_FAILED',
          'The mailbox could not be selected.',
        );
      }

      return new ImapMailboxFolderSession(
        this.client,
        lock,
        mailbox.uidValidity,
        mailbox.uidNext,
        mailbox.exists,
        this.maxBodyBytes,
      );
    } catch (error) {
      try {
        lock?.release();
      } catch {
        // Best-effort release.
      }

      if (error instanceof MailboxSyncError) throw error;

      throw new MailboxSyncError(
        toMailboxFailureCode(error),
        'Mailbox folder selection failed.',
      );
    }
  }

  async close(): Promise<void> {
    try {
      await this.client.logout();
    } catch {
      try {
        this.client.close();
      } catch {
        // The socket is already gone.
      }
    }
  }
}

@Injectable()
export class ImapMailboxReaderFactory implements MailboxReaderFactory {
  constructor(
    private readonly destinationResolver: MailDestinationResolver,
    private readonly maxBodyBytes: number = 512 * 1024,
  ) {}

  async create(account: MailboxAccountSnapshot): Promise<MailboxReader> {
    if (!isAllowedMailPort('IMAP', account.imapPort)) {
      throw new MailboxSyncError(
        'INVALID_CONFIGURATION',
        'The saved IMAP port is not allowed.',
      );
    }

    let destination: ResolvedMailDestination;

    try {
      destination = await this.destinationResolver.resolve(
        account.imapHost,
        READER_TIMEOUTS.dnsLookupMs,
      );
    } catch (error) {
      throw new MailboxSyncError(
        toMailboxFailureCode(error),
        'The IMAP destination could not be resolved.',
      );
    }

    let password: string;

    try {
      password = decryptCredential(
        account.imapPasswordEncrypted,
        readEncryptionKey(),
      );
    } catch {
      throw new MailboxSyncError(
        'CREDENTIAL_UNAVAILABLE',
        'The saved IMAP credential could not be decrypted.',
      );
    }

    const client = new ImapFlow({
      host: destination.address,
      port: account.imapPort,
      secure: account.imapSecurity === 'TLS',
      ...(account.imapSecurity === 'STARTTLS' ? { doSTARTTLS: true } : {}),
      servername: destination.host,
      auth: { user: account.imapUsername, pass: password },
      tls: {
        rejectUnauthorized: true,
        servername: destination.host,
      },
      logger: false,
      logRaw: false,
      emitLogs: false,
      disableAutoIdle: true,
      disableAutoEnable: true,
      disableCompression: true,
      connectionTimeout: READER_TIMEOUTS.connectionMs,
      greetingTimeout: READER_TIMEOUTS.greetingMs,
      socketTimeout: READER_TIMEOUTS.socketMs,
    });

    // ImapFlow emits connection errors on the client as well as rejecting the
    // pending operation. Consume the event without logging its detail.
    client.on('error', () => {});

    try {
      await withConnectionTimeout(client.connect(), READER_TIMEOUTS.overallMs);
    } catch (error) {
      try {
        client.close();
      } catch {
        // Best-effort close.
      }

      throw new MailboxSyncError(
        toMailboxFailureCode(error),
        'The IMAP connection could not be established.',
      );
    }

    return new ImapMailboxReader(client, this.maxBodyBytes);
  }
}
