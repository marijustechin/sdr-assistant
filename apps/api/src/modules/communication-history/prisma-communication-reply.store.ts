import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import {
  isPublicMailDomain,
  normalizeAddress,
  normalizeDomain,
} from './communication-history.addresses.js';
import { matchReplyToSend } from './communication-reply.match.js';
import type { CommunicationReplyStore } from './communication-reply.store.js';
import {
  type CommunicationReplyCategory,
  type CommunicationReplyView,
  type PendingReply,
} from './communication-reply.types.js';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class PrismaCommunicationReplyStore implements CommunicationReplyStore {
  constructor(private readonly prisma: PrismaService) {}

  async linkNewReplies(emailAccountId: string): Promise<number> {
    const sends = await this.prisma.researchFirstContactSend.findMany({
      where: {
        emailAccountId,
        outcome: { in: ['SENT', 'UNCERTAIN'] },
      },
      select: {
        id: true,
        rfcMessageId: true,
        recipientAddress: true,
        recipientDomain: true,
        recipient: { select: { alternativeEmails: true } },
        execution: { select: { researchId: true } },
      },
    });

    if (sends.length === 0) return 0;

    const ids = [...new Set(sends.map((send) => send.rfcMessageId))];
    const messages = await this.prisma.communicationMessage.findMany({
      where: {
        emailAccountId,
        direction: 'INBOUND',
        OR: [
          { threadKey: { in: ids } },
          { inReplyTo: { in: ids } },
          { references: { hasSome: ids } },
        ],
      },
      select: {
        id: true,
        subject: true,
        fromAddress: true,
        inReplyTo: true,
        references: true,
        threadKey: true,
      },
    });

    if (messages.length === 0) return 0;

    const data: {
      messageId: string;
      researchId: string;
      sendId: string;
      inputFingerprint: string;
      updatedAt: Date;
    }[] = [];

    for (const message of messages) {
      const send = matchReplyToSend({
        sends: sends.map((candidate) => ({
          id: candidate.id,
          rfcMessageId: candidate.rfcMessageId,
          recipientAddress: candidate.recipientAddress,
          recipientDomain: candidate.recipientDomain,
          alternativeEmails: candidate.recipient.alternativeEmails,
        })),
        message,
      });

      if (send === null) continue;

      const source = sends.find((candidate) => candidate.id === send.id);

      if (source === undefined) continue;

      data.push({
        messageId: message.id,
        researchId: source.execution.researchId,
        sendId: source.id,
        inputFingerprint: createHash('sha256')
          .update(`${message.id}|${message.subject}`)
          .digest('hex'),
        updatedAt: new Date(),
      });
    }

    if (data.length === 0) return 0;

    const created = await this.prisma.communicationReply.createMany({
      data,
      skipDuplicates: true,
    });

    return created.count;
  }

  async listProcessable(
    emailAccountId: string,
    limit: number,
  ): Promise<PendingReply[]> {
    const rows = await this.prisma.communicationReply.findMany({
      where: {
        status: { in: ['PENDING', 'FAILED'] },
        attemptCount: { lt: 3 },
        send: { emailAccountId },
      },
      orderBy: [{ createdAt: 'asc' }],
      take: limit,
      select: {
        id: true,
        messageId: true,
        researchId: true,
        sendId: true,
        status: true,
        attemptCount: true,
        message: { select: { subject: true } },
        send: {
          select: {
            recipient: {
              select: {
                companyName: true,
                domain: true,
              },
            },
          },
        },
        research: {
          select: {
            product: { select: { name: true } },
            communicationSettings: {
              select: { initialEmailSubject: true },
            },
          },
        },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      messageId: row.messageId,
      researchId: row.researchId,
      sendId: row.sendId,
      companyName:
        row.send.recipient.companyName ?? row.send.recipient.domain,
      productName: row.research.product.name,
      outboundSubject:
        row.research.communicationSettings?.initialEmailSubject ?? null,
      replySubject: row.message.subject,
      attemptCount: row.attemptCount,
      status: row.status,
    }));
  }

  async markAssessed(input: {
    readonly id: string;
    readonly category: CommunicationReplyCategory;
    readonly summary: string;
    readonly optOut: boolean;
    readonly model: string;
    readonly promptVersion: string;
    readonly contractVersion: string;
    readonly processedAt: Date;
  }): Promise<void> {
    await this.prisma.communicationReply.update({
      where: { id: input.id },
      data: {
        category: input.category,
        summary: input.summary,
        optOut: input.optOut,
        status: 'ASSESSED',
        failureCode: null,
        model: input.model,
        promptVersion: input.promptVersion,
        contractVersion: input.contractVersion,
        processedAt: input.processedAt,
        lastAttemptAt: input.processedAt,
      },
    });
  }

  async markFailed(input: {
    readonly id: string;
    readonly failureCode: string;
    readonly attemptedAt: Date;
  }): Promise<void> {
    await this.prisma.communicationReply.update({
      where: { id: input.id },
      data: {
        status: 'FAILED',
        failureCode: input.failureCode,
        attemptCount: { increment: 1 },
        lastAttemptAt: input.attemptedAt,
      },
    });
  }

  async recordOptOut(input: {
    readonly scope: 'EMAIL' | 'DOMAIN';
    readonly value: string;
    readonly sourceMessageId: string;
    readonly note: string;
  }): Promise<boolean> {
    const value =
      input.scope === 'EMAIL'
        ? normalizeAddress(input.value)
        : normalizeDomain(input.value);

    if (value === null) return false;
    if (input.scope === 'DOMAIN' && isPublicMailDomain(value)) return false;

    const existing = await this.prisma.communicationSuppression.findUnique({
      where: { scope_value: { scope: input.scope, value } },
    });

    if (existing !== null) return true;

    try {
      await this.prisma.communicationSuppression.create({
        data: {
          scope: input.scope,
          value,
          reason: 'OPT_OUT',
          note: input.note,
          sourceMessageId: input.sourceMessageId,
        },
      });
      return true;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return true;
    }
  }

  async listForResearch(
    researchId: string,
  ): Promise<CommunicationReplyView> {
    const rows = await this.prisma.communicationReply.findMany({
      where: { researchId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        category: true,
        summary: true,
        optOut: true,
        status: true,
        failureCode: true,
        createdAt: true,
        message: {
          select: {
            fromAddress: true,
            subject: true,
            receivedAt: true,
          },
        },
        send: {
          select: {
            recipient: {
              select: {
                id: true,
                companyName: true,
                domain: true,
              },
            },
          },
        },
      },
    });

    const companies = new Set<string>();
    const summary = {
      total: rows.length,
      repliedCompanies: 0,
      interested: 0,
      questions: 0,
      negative: 0,
      autoReplies: 0,
      optOuts: 0,
      other: 0,
      pending: 0,
      failed: 0,
    };

    for (const row of rows) {
      companies.add(row.send.recipient.id);

      switch (row.category) {
        case 'INTERESTED':
          summary.interested += 1;
          break;
        case 'QUESTION':
          summary.questions += 1;
          break;
        case 'NEGATIVE':
          summary.negative += 1;
          break;
        case 'AUTO_REPLY':
          summary.autoReplies += 1;
          break;
        case 'OPT_OUT':
          summary.optOuts += 1;
          break;
        case 'OTHER':
          summary.other += 1;
          break;
        default:
          break;
      }

      if (row.status === 'PENDING') summary.pending += 1;
      if (row.status === 'FAILED') summary.failed += 1;
    }

    summary.repliedCompanies = companies.size;

    return {
      summary,
      items: rows.slice(0, 200).map((row) => ({
        id: row.id,
        category: row.category,
        summary: row.summary,
        optOut: row.optOut,
        status: row.status,
        failureCode: row.failureCode,
        companyName:
          row.send.recipient.companyName ?? row.send.recipient.domain,
        companyDomain: row.send.recipient.domain,
        fromAddress: row.message.fromAddress,
        subject: row.message.subject,
        receivedAt:
          row.message.receivedAt?.toISOString() ?? row.createdAt.toISOString(),
      })),
    };
  }
}
