import { Injectable } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { normalizeParticipants } from './communication-history.addresses.js';
import type { CommunicationHistoryStore } from './communication-history.store.js';
import type {
  CommunicationHistoryAccount,
  CommunicationHistoryMessage,
  CommunicationHistoryResearch,
  CommunicationThreadCounterparty,
} from './communication-history.types.js';

const MESSAGE_SELECT = {
  id: true,
  emailAccountId: true,
  threadKey: true,
  direction: true,
  fromAddress: true,
  to: true,
  cc: true,
  sentAt: true,
  receivedAt: true,
  createdAt: true,
} as const;

const INDEX_ROW_SELECT = {
  emailAccountId: true,
  threadKey: true,
  address: true,
  domain: true,
  outboundCount: true,
  inboundCount: true,
  firstSeenAt: true,
  lastSeenAt: true,
} as const;

function toMessage(
  row: Prisma.CommunicationMessageGetPayload<{ select: typeof MESSAGE_SELECT }>,
): CommunicationHistoryMessage {
  return {
    id: row.id,
    emailAccountId: row.emailAccountId,
    threadKey: row.threadKey,
    direction: row.direction,
    fromAddress: row.fromAddress,
    to: normalizeParticipants(row.to),
    cc: normalizeParticipants(row.cc),
    sentAt: row.sentAt,
    receivedAt: row.receivedAt,
    createdAt: row.createdAt,
  };
}

@Injectable()
export class PrismaCommunicationHistoryStore
  implements CommunicationHistoryStore
{
  constructor(private readonly prisma: PrismaService) {}

  async loadAccounts(): Promise<CommunicationHistoryAccount[]> {
    return this.prisma.emailAccount.findMany({
      select: { id: true, emailAddress: true },
    });
  }

  async loadMessages(): Promise<CommunicationHistoryMessage[]> {
    const rows = await this.prisma.communicationMessage.findMany({
      select: MESSAGE_SELECT,
    });

    return rows.map(toMessage);
  }

  async loadMessagesForAccount(
    emailAccountId: string,
  ): Promise<CommunicationHistoryMessage[]> {
    const rows = await this.prisma.communicationMessage.findMany({
      where: { emailAccountId },
      select: MESSAGE_SELECT,
    });

    return rows.map(toMessage);
  }

  async loadMessagesForThreads(
    emailAccountId: string,
    threadKeys: readonly string[],
  ): Promise<CommunicationHistoryMessage[]> {
    if (threadKeys.length === 0) return [];

    const rows = await this.prisma.communicationMessage.findMany({
      where: {
        emailAccountId,
        threadKey: { in: [...threadKeys] },
      },
      select: MESSAGE_SELECT,
    });

    return rows.map(toMessage);
  }

  async loadResearch(
    researchId: string,
  ): Promise<CommunicationHistoryResearch | null> {
    const research = await this.prisma.research.findUnique({
      where: { id: researchId },
      select: {
        id: true,
        recipients: {
          orderBy: { sourceCompanyIndex: 'asc' },
          select: {
            id: true,
            domain: true,
            companyName: true,
            primaryEmail: true,
            alternativeEmails: true,
          },
        },
      },
    });

    if (research === null) return null;

    return {
      id: research.id,
      companies: research.recipients.map((recipient) => ({
        id: recipient.id,
        domain: recipient.domain,
        companyName: recipient.companyName ?? recipient.domain,
        primaryEmail: recipient.primaryEmail,
        alternativeEmails: recipient.alternativeEmails,
      })),
    };
  }

  async loadIndexRows(): Promise<CommunicationThreadCounterparty[]> {
    const rows = await this.prisma.communicationThreadCounterparty.findMany({
      select: INDEX_ROW_SELECT,
    });

    return rows.map((row) => ({ ...row }));
  }

  async listMessageAccountIds(): Promise<string[]> {
    const groups = await this.prisma.communicationMessage.groupBy({
      by: ['emailAccountId'],
    });

    return groups.map((group) => group.emailAccountId);
  }

  async listIndexedAccountIds(): Promise<string[]> {
    const groups =
      await this.prisma.communicationThreadCounterparty.groupBy({
        by: ['emailAccountId'],
      });

    return groups.map((group) => group.emailAccountId);
  }

  async replaceAll(
    rows: readonly CommunicationThreadCounterparty[],
  ): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      await transaction.communicationThreadCounterparty.deleteMany();
      await this.insertRows(transaction, rows);
    });
  }

  async replaceAccount(
    emailAccountId: string,
    rows: readonly CommunicationThreadCounterparty[],
  ): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      await transaction.communicationThreadCounterparty.deleteMany({
        where: { emailAccountId },
      });
      await this.insertRows(transaction, rows);
    });
  }

  async replaceThreads(
    emailAccountId: string,
    threadKeys: readonly string[],
    rows: readonly CommunicationThreadCounterparty[],
  ): Promise<void> {
    if (threadKeys.length === 0) return;

    await this.prisma.$transaction(async (transaction) => {
      await transaction.communicationThreadCounterparty.deleteMany({
        where: {
          emailAccountId,
          threadKey: { in: [...new Set(threadKeys)] },
        },
      });
      await this.insertRows(transaction, rows);
    });
  }

  private async insertRows(
    transaction: Prisma.TransactionClient,
    rows: readonly CommunicationThreadCounterparty[],
  ): Promise<void> {
    for (let offset = 0; offset < rows.length; offset += 500) {
      const chunk = rows.slice(offset, offset + 500);

      await transaction.communicationThreadCounterparty.createMany({
        data: chunk.map((row) => ({
          emailAccountId: row.emailAccountId,
          threadKey: row.threadKey,
          address: row.address,
          domain: row.domain,
          outboundCount: row.outboundCount,
          inboundCount: row.inboundCount,
          firstSeenAt: row.firstSeenAt,
          lastSeenAt: row.lastSeenAt,
        })),
        skipDuplicates: true,
      });
    }
  }
}
