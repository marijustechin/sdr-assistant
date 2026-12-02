import { Buffer } from 'node:buffer';

import { Inject, Injectable } from '@nestjs/common';
import { ImapFlow, type ListResponse } from 'imapflow';

import {
  CONNECTION_VERIFICATION_TIMEOUTS,
  isAllowedMailPort,
} from '../email-accounts/email-connection.constants.js';
import {
  decryptCredential,
  readEncryptionKey,
} from '../email-accounts/credential-encryption.js';
import { withConnectionTimeout } from '../email-accounts/email-connection-errors.js';
import { MAIL_DESTINATION_RESOLVER } from '../email-accounts/email-connection.tokens.js';
import type { MailDestinationResolver } from '../email-accounts/mail-destination.js';
import { discoverMailboxFolders } from '../mailbox-sync/mailbox-folder-discovery.js';
import type { MailboxFolderDescriptor } from '../mailbox-sync/mailbox-sync.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

import type {
  FirstContactSentCopyPort,
  SentCopyResult,
} from './first-contact.ports.js';

const SENT_COPY_TIMEOUTS = {
  connectionMs: CONNECTION_VERIFICATION_TIMEOUTS.connectionMs,
  greetingMs: CONNECTION_VERIFICATION_TIMEOUTS.greetingMs,
  socketMs: CONNECTION_VERIFICATION_TIMEOUTS.socketMs,
  overallMs: 30_000,
  dnsLookupMs: CONNECTION_VERIFICATION_TIMEOUTS.dnsLookupMs,
} as const;

/** Narrow IMAP surface used by the pure append policy; faked in tests. */
export type SentFolderClient = {
  listFolders(): Promise<readonly MailboxFolderDescriptor[]>;
  hasMessageId(path: string, rfcMessageId: string): Promise<boolean>;
  append(
    path: string,
    rawMessage: Uint8Array,
    sentAt: Date,
  ): Promise<boolean>;
};

function failed(
  failureCode:
    | 'SENT_FOLDER_NOT_FOUND'
    | 'IMAP_SEARCH_FAILED'
    | 'IMAP_APPEND_FAILED'
    | 'INVALID_CONFIGURATION'
    | 'CREDENTIAL_UNAVAILABLE'
    | 'CONNECTION_FAILED',
): SentCopyResult {
  return { status: 'FAILED', failureCode };
}

/**
 * Discovers the actual Sent folder and appends exactly once. Search failures
 * fail closed: appending without a successful duplicate check could create a
 * second copy. The caller treats every failure as non-fatal to SMTP.
 */
export async function appendRawToSentFolder(
  client: SentFolderClient,
  input: {
    readonly rfcMessageId: string;
    readonly rawMessage: Uint8Array;
    readonly sentAt: Date;
  },
): Promise<SentCopyResult> {
  let folders: readonly MailboxFolderDescriptor[];

  try {
    folders = await client.listFolders();
  } catch {
    return failed('CONNECTION_FAILED');
  }

  const sent = discoverMailboxFolders(folders).sent;

  if (sent === null) {
    return failed('SENT_FOLDER_NOT_FOUND');
  }

  let exists: boolean;

  try {
    exists = await client.hasMessageId(sent.path, input.rfcMessageId);
  } catch {
    return failed('IMAP_SEARCH_FAILED');
  }

  if (exists) {
    return { status: 'DUPLICATE' };
  }

  try {
    const appended = await client.append(
      sent.path,
      input.rawMessage,
      input.sentAt,
    );

    return appended ? { status: 'SAVED' } : failed('IMAP_APPEND_FAILED');
  } catch {
    return failed('IMAP_APPEND_FAILED');
  }
}

class ImapSentFolderClient implements SentFolderClient {
  constructor(private readonly client: ImapFlow) {}

  async listFolders(): Promise<readonly MailboxFolderDescriptor[]> {
    const folders = await this.client.list();

    return folders.map((folder: ListResponse) => ({
      path: folder.path,
      name: folder.name,
      specialUse: folder.specialUse ?? null,
      specialUseSource: folder.specialUseSource ?? null,
      selectable: !folder.flags.has('\\Noselect'),
    }));
  }

  async hasMessageId(path: string, rfcMessageId: string): Promise<boolean> {
    const lock = await this.client.getMailboxLock(path, {
      readOnly: true,
      acquireTimeout: 15_000,
    });

    try {
      const matches = await this.client.search({
        header: { 'message-id': `<${rfcMessageId}>` },
      });

      return Array.isArray(matches) && matches.length > 0;
    } finally {
      lock.release();
    }
  }

  async append(
    path: string,
    rawMessage: Uint8Array,
    sentAt: Date,
  ): Promise<boolean> {
    const result = await this.client.append(
      path,
      Buffer.from(rawMessage),
      ['\\Seen'],
      sentAt,
    );

    return result !== false;
  }
}

@Injectable()
export class ImapFirstContactSentCopy implements FirstContactSentCopyPort {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(MAIL_DESTINATION_RESOLVER)
    private readonly destinationResolver: MailDestinationResolver,
  ) {}

  async append(input: {
    readonly emailAccountId: string;
    readonly rfcMessageId: string;
    readonly rawMessage: Uint8Array;
    readonly sentAt: Date;
  }): Promise<SentCopyResult> {
    const account = await this.prisma.emailAccount.findUnique({
      where: { id: input.emailAccountId },
      select: {
        enabled: true,
        imapHost: true,
        imapPort: true,
        imapSecurity: true,
        imapUsername: true,
        imapPasswordEncrypted: true,
      },
    });

    if (account === null || !account.enabled) {
      return failed('INVALID_CONFIGURATION');
    }

    if (!isAllowedMailPort('IMAP', account.imapPort)) {
      return failed('INVALID_CONFIGURATION');
    }

    let destination: Awaited<
      ReturnType<MailDestinationResolver['resolve']>
    >;

    try {
      destination = await this.destinationResolver.resolve(
        account.imapHost,
        SENT_COPY_TIMEOUTS.dnsLookupMs,
      );
    } catch {
      return failed('CONNECTION_FAILED');
    }

    let password: string;

    try {
      password = decryptCredential(
        account.imapPasswordEncrypted,
        readEncryptionKey(),
      );
    } catch {
      return failed('CREDENTIAL_UNAVAILABLE');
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
      connectionTimeout: SENT_COPY_TIMEOUTS.connectionMs,
      greetingTimeout: SENT_COPY_TIMEOUTS.greetingMs,
      socketTimeout: SENT_COPY_TIMEOUTS.socketMs,
    });

    client.on('error', () => {});

    try {
      await withConnectionTimeout(
        client.connect(),
        SENT_COPY_TIMEOUTS.overallMs,
      );

      return await appendRawToSentFolder(new ImapSentFolderClient(client), {
        rfcMessageId: input.rfcMessageId,
        rawMessage: input.rawMessage,
        sentAt: input.sentAt,
      });
    } catch {
      return failed('CONNECTION_FAILED');
    } finally {
      try {
        await client.logout();
      } catch {
        try {
          client.close();
        } catch {
          // The socket is already gone.
        }
      }
    }
  }
}
