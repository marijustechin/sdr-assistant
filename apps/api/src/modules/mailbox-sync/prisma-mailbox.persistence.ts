import { Injectable } from '@nestjs/common';
import { Buffer } from 'node:buffer';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { imapFingerprint } from './mailbox-account.js';
import { MailboxSyncError } from './mailbox-sync.errors.js';
import type { MailboxPersistence } from './mailbox-sync.persistence.js';
import type {
  MailboxAccountSnapshot,
  MailboxAccountState,
  MailboxChunkCommit,
  MailboxChunkCommitResult,
  MailboxFolderRole,
  MailboxFolderState,
  MailboxMessageSummary,
  MailboxMessageRecord,
  MailboxSecurity,
  MailboxSyncStatus,
  MailboxBodyFormat,
  MailboxBodyStatus,
  MailboxMessageDirection,
  MailboxMessageSource,
} from './mailbox-sync.types.js';

type EmailAccountRow = {
  id: string;
  emailAddress: string;
  enabled: boolean;
  imapHost: string;
  imapPort: number;
  imapSecurity: string;
  imapUsername: string;
  imapPasswordEncrypted: string;
};

type SyncAccountRow = {
  emailAccountId: string;
  imapFingerprint: string;
  status: string;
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

type SyncFolderRow = {
  id: string;
  emailAccountId: string;
  role: string;
  path: string;
  uidValidity: bigint | null;
  lastUid: bigint;
  uidNext: bigint | null;
  initialSyncCompleted: boolean;
  importedCount: number;
  lastErrorCode: string | null;
  lastErrorAt: Date | null;
};

const ACCOUNT_SELECT = {
  id: true,
  emailAddress: true,
  enabled: true,
  imapHost: true,
  imapPort: true,
  imapSecurity: true,
  imapUsername: true,
  imapPasswordEncrypted: true,
} as const;

const FOLDER_SELECT = {
  id: true,
  emailAccountId: true,
  role: true,
  path: true,
  uidValidity: true,
  lastUid: true,
  uidNext: true,
  initialSyncCompleted: true,
  importedCount: true,
  lastErrorCode: true,
  lastErrorAt: true,
} as const;

function toAccountSnapshot(row: EmailAccountRow): MailboxAccountSnapshot {
  return {
    id: row.id,
    emailAddress: row.emailAddress,
    enabled: row.enabled,
    imapHost: row.imapHost,
    imapPort: row.imapPort,
    imapSecurity: row.imapSecurity as MailboxSecurity,
    imapUsername: row.imapUsername,
    imapPasswordEncrypted: row.imapPasswordEncrypted,
  };
}

function toAccountState(row: SyncAccountRow): MailboxAccountState {
  return {
    emailAccountId: row.emailAccountId,
    imapFingerprint: row.imapFingerprint,
    status: row.status as MailboxSyncStatus,
    inboxFolderPath: row.inboxFolderPath,
    sentFolderPath: row.sentFolderPath,
    inboxFolderFound: row.inboxFolderFound,
    sentFolderFound: row.sentFolderFound,
    lastAttemptAt: row.lastAttemptAt,
    lastSuccessAt: row.lastSuccessAt,
    nextAttemptAt: row.nextAttemptAt,
    failureCode: row.failureCode,
    lastRunImported: row.lastRunImported,
    leaseToken: row.leaseToken,
    leaseUntil: row.leaseUntil,
  };
}

function toFolderState(row: SyncFolderRow): MailboxFolderState {
  return {
    id: row.id,
    emailAccountId: row.emailAccountId,
    role: row.role as MailboxFolderRole,
    path: row.path,
    uidValidity: row.uidValidity,
    lastUid: row.lastUid,
    uidNext: row.uidNext,
    initialSyncCompleted: row.initialSyncCompleted,
    importedCount: row.importedCount,
    lastErrorCode: row.lastErrorCode,
    lastErrorAt: row.lastErrorAt,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function toMessageInput(
  message: MailboxMessageRecord,
): Prisma.CommunicationMessageCreateManyInput {
  return {
    emailAccountId: message.emailAccountId,
    source: message.source as MailboxMessageSource,
    direction: message.direction as MailboxMessageDirection,
    identityKey: message.identityKey,
    rfcMessageId: message.rfcMessageId,
    threadKey: message.threadKey,
    inReplyTo: message.inReplyTo,
    references: message.references,
    subject: message.subject,
    fromName: message.fromName,
    fromAddress: message.fromAddress,
    to: message.to as unknown as Prisma.InputJsonValue,
    cc: message.cc as unknown as Prisma.InputJsonValue,
    replyTo: message.replyTo as unknown as Prisma.InputJsonValue,
    sentAt: message.sentAt,
    receivedAt: message.receivedAt,
    folderRole: message.folderRole as MailboxFolderRole,
    folderPath: message.folderPath,
    uidValidity: message.uidValidity,
    uid: message.uid,
    sizeBytes: message.sizeBytes,
    hasAttachments: message.hasAttachments,
    attachmentCount: message.attachmentCount,
    attachments: message.attachments as unknown as Prisma.InputJsonValue,
    bodyStatus: message.bodyStatus as MailboxBodyStatus,
    bodyFormat: message.bodyFormat as MailboxBodyFormat,
    bodyCiphertext:
      message.bodyCiphertext === null
        ? null
        : Buffer.from(message.bodyCiphertext),
    bodyChars: message.bodyChars,
    bodyTruncated: message.bodyTruncated,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
  };
}

@Injectable()
export class PrismaMailboxPersistence implements MailboxPersistence {
  constructor(private readonly prisma: PrismaService) {}

  async listEnabledAccounts(): Promise<MailboxAccountSnapshot[]> {
    const rows = await this.prisma.emailAccount.findMany({
      where: { enabled: true },
      orderBy: { createdAt: 'asc' },
      select: ACCOUNT_SELECT,
    });

    return rows.map(toAccountSnapshot);
  }

  async getAccount(id: string): Promise<MailboxAccountSnapshot | null> {
    const row = await this.prisma.emailAccount.findUnique({
      where: { id },
      select: ACCOUNT_SELECT,
    });

    return row === null ? null : toAccountSnapshot(row);
  }

  async getAccountState(id: string): Promise<MailboxAccountState | null> {
    const row = await this.prisma.mailboxSyncAccount.findUnique({
      where: { emailAccountId: id },
    });

    return row === null ? null : toAccountState(row);
  }

  async createAccountState(state: MailboxAccountState): Promise<void> {
    try {
      await this.prisma.mailboxSyncAccount.create({
        data: {
          emailAccountId: state.emailAccountId,
          imapFingerprint: state.imapFingerprint,
          status: state.status,
          inboxFolderPath: state.inboxFolderPath,
          sentFolderPath: state.sentFolderPath,
          inboxFolderFound: state.inboxFolderFound,
          sentFolderFound: state.sentFolderFound,
          lastAttemptAt: state.lastAttemptAt,
          lastSuccessAt: state.lastSuccessAt,
          nextAttemptAt: state.nextAttemptAt,
          failureCode: state.failureCode,
          lastRunImported: state.lastRunImported,
          leaseToken: state.leaseToken,
          leaseUntil: state.leaseUntil,
        },
      });
    } catch (error) {
      // A concurrent run may have created the row first; the caller re-reads it.
      if (!isUniqueViolation(error)) throw error;
    }
  }

  async updateAccountState(
    id: string,
    patch: Partial<MailboxAccountState>,
  ): Promise<void> {
    await this.prisma.mailboxSyncAccount.update({
      where: { emailAccountId: id },
      data: {
        ...(patch.imapFingerprint === undefined
          ? {}
          : { imapFingerprint: patch.imapFingerprint }),
        ...(patch.status === undefined ? {} : { status: patch.status }),
        ...(patch.inboxFolderPath === undefined
          ? {}
          : { inboxFolderPath: patch.inboxFolderPath }),
        ...(patch.sentFolderPath === undefined
          ? {}
          : { sentFolderPath: patch.sentFolderPath }),
        ...(patch.inboxFolderFound === undefined
          ? {}
          : { inboxFolderFound: patch.inboxFolderFound }),
        ...(patch.sentFolderFound === undefined
          ? {}
          : { sentFolderFound: patch.sentFolderFound }),
        ...(patch.lastAttemptAt === undefined
          ? {}
          : { lastAttemptAt: patch.lastAttemptAt }),
        ...(patch.lastSuccessAt === undefined
          ? {}
          : { lastSuccessAt: patch.lastSuccessAt }),
        ...(patch.nextAttemptAt === undefined
          ? {}
          : { nextAttemptAt: patch.nextAttemptAt }),
        ...(patch.failureCode === undefined
          ? {}
          : { failureCode: patch.failureCode }),
        ...(patch.lastRunImported === undefined
          ? {}
          : { lastRunImported: patch.lastRunImported }),
        ...(patch.leaseToken === undefined
          ? {}
          : { leaseToken: patch.leaseToken }),
        ...(patch.leaseUntil === undefined
          ? {}
          : { leaseUntil: patch.leaseUntil }),
      },
    });
  }

  async resetFolders(id: string): Promise<void> {
    await this.prisma.mailboxSyncFolder.deleteMany({
      where: { emailAccountId: id },
    });
  }

  async getFolderState(
    id: string,
    role: MailboxFolderRole,
  ): Promise<MailboxFolderState | null> {
    const row = await this.prisma.mailboxSyncFolder.findUnique({
      where: { emailAccountId_role: { emailAccountId: id, role } },
      select: FOLDER_SELECT,
    });

    return row === null ? null : toFolderState(row);
  }

  async listFolderStates(id: string): Promise<MailboxFolderState[]> {
    const rows = await this.prisma.mailboxSyncFolder.findMany({
      where: { emailAccountId: id },
      orderBy: { role: 'asc' },
      select: FOLDER_SELECT,
    });

    return rows.map(toFolderState);
  }

  async getMessageSummary(id: string): Promise<MailboxMessageSummary> {
    const [total, inbound, outbound] = await Promise.all([
      this.prisma.communicationMessage.count({
        where: { emailAccountId: id },
      }),
      this.prisma.communicationMessage.count({
        where: { emailAccountId: id, direction: 'INBOUND' },
      }),
      this.prisma.communicationMessage.count({
        where: { emailAccountId: id, direction: 'OUTBOUND' },
      }),
    ]);

    return { total, inbound, outbound };
  }

  async saveFolderState(
    state: MailboxFolderState,
  ): Promise<MailboxFolderState> {
    const row = await this.prisma.mailboxSyncFolder.upsert({
      where: {
        emailAccountId_role: {
          emailAccountId: state.emailAccountId,
          role: state.role,
        },
      },
      create: {
        ...(state.id === '' ? {} : { id: state.id }),
        emailAccountId: state.emailAccountId,
        role: state.role,
        path: state.path,
        uidValidity: state.uidValidity,
        lastUid: state.lastUid,
        uidNext: state.uidNext,
        initialSyncCompleted: state.initialSyncCompleted,
        importedCount: state.importedCount,
        lastErrorCode: state.lastErrorCode,
        lastErrorAt: state.lastErrorAt,
      },
      update: {
        path: state.path,
        uidValidity: state.uidValidity,
        lastUid: state.lastUid,
        uidNext: state.uidNext,
        initialSyncCompleted: state.initialSyncCompleted,
        importedCount: state.importedCount,
        lastErrorCode: state.lastErrorCode,
        lastErrorAt: state.lastErrorAt,
      },
      select: FOLDER_SELECT,
    });

    return toFolderState(row);
  }

  async acquireLease(
    id: string,
    token: string,
    now: Date,
    leaseUntil: Date,
  ): Promise<boolean> {
    const existing = await this.prisma.mailboxSyncAccount.findUnique({
      where: { emailAccountId: id },
      select: { leaseToken: true, leaseUntil: true },
    });

    if (existing === null) {
      throw new MailboxSyncError(
        'MAILBOX_SYNC_FAILED',
        'Mailbox synchronization state is missing.',
      );
    }

    if (
      existing.leaseToken !== null &&
      existing.leaseUntil !== null &&
      existing.leaseUntil.getTime() > now.getTime()
    ) {
      return false;
    }

    const updated = await this.prisma.mailboxSyncAccount.updateMany({
      where: {
        emailAccountId: id,
        OR: [
          { leaseToken: null },
          { leaseUntil: null },
          { leaseUntil: { lte: now } },
        ],
      },
      data: {
        status: 'RUNNING',
        leaseToken: token,
        leaseUntil,
        lastAttemptAt: now,
        failureCode: null,
        lastRunImported: 0,
      },
    });

    return updated.count === 1;
  }

  async commitChunk(
    input: MailboxChunkCommit,
  ): Promise<MailboxChunkCommitResult> {
    return this.prisma.$transaction(async (transaction) => {
      const account = await transaction.emailAccount.findUnique({
        where: { id: input.accountId },
        select: ACCOUNT_SELECT,
      });

      if (account === null || !account.enabled) {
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

      const syncAccount = await transaction.mailboxSyncAccount.findUnique({
        where: { emailAccountId: input.accountId },
        select: { leaseToken: true, leaseUntil: true },
      });

      if (
        syncAccount === null ||
        syncAccount.leaseToken !== input.leaseToken ||
        syncAccount.leaseUntil === null ||
        syncAccount.leaseUntil.getTime() <= input.now.getTime()
      ) {
        throw new MailboxSyncError(
          'EXECUTION_LOST',
          'This synchronization no longer owns the account lease.',
        );
      }

      const heartbeat = await transaction.mailboxSyncAccount.updateMany({
        where: {
          emailAccountId: input.accountId,
          leaseToken: input.leaseToken,
          leaseUntil: { gt: input.now },
        },
        data: { leaseUntil: input.leaseUntil },
      });

      if (heartbeat.count !== 1) {
        throw new MailboxSyncError(
          'EXECUTION_LOST',
          'This synchronization no longer owns the account lease.',
        );
      }

      const folder = await transaction.mailboxSyncFolder.findUnique({
        where: {
          emailAccountId_role: {
            emailAccountId: input.accountId,
            role: input.role,
          },
        },
        select: FOLDER_SELECT,
      });

      if (
        folder === null ||
        folder.uidValidity === null ||
        folder.uidValidity !== input.uidValidity ||
        folder.lastUid !== input.expectedLastUid
      ) {
        throw new MailboxSyncError(
          'CURSOR_CONFLICT',
          'The folder cursor changed during synchronization.',
        );
      }

      const created =
        input.messages.length === 0
          ? { count: 0 }
          : await transaction.communicationMessage.createMany({
              data: input.messages.map(toMessageInput),
              skipDuplicates: true,
            });

      await transaction.mailboxSyncFolder.update({
        where: { id: folder.id },
        data: {
          lastUid: input.newLastUid,
          uidNext: input.uidNext,
          initialSyncCompleted: input.completed,
          importedCount: { increment: created.count },
          lastErrorCode: null,
          lastErrorAt: null,
        },
      });

      await transaction.mailboxSyncAccount.update({
        where: { emailAccountId: input.accountId },
        data: { lastRunImported: { increment: created.count } },
      });

      return { inserted: created.count };
    });
  }

  async completeAccount(
    id: string,
    token: string,
    imported: number,
    now: Date,
  ): Promise<void> {
    await this.prisma.mailboxSyncAccount.updateMany({
      where: { emailAccountId: id, leaseToken: token },
      data: {
        status: 'IDLE',
        leaseToken: null,
        leaseUntil: null,
        lastSuccessAt: now,
        failureCode: null,
        nextAttemptAt: null,
        lastRunImported: imported,
      },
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
    await this.prisma.mailboxSyncAccount.updateMany({
      where: { emailAccountId: id, leaseToken: token },
      data: {
        status: 'FAILED',
        leaseToken: null,
        leaseUntil: null,
        failureCode,
        nextAttemptAt,
        lastRunImported: imported,
        lastAttemptAt: now,
      },
    });
  }
}
