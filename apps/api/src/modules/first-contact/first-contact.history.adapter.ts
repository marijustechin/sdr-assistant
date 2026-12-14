import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import {
  domainOf,
  isPublicMailDomain,
  normalizeAddress,
  normalizeDomain,
  normalizeParticipants,
} from '../communication-history/communication-history.addresses.js';
import { CommunicationHistoryIndexService } from '../communication-history/communication-history.index.service.js';
import { CommunicationHistoryService } from '../communication-history/communication-history.service.js';
import type { CommunicationHistoryContract } from '../communication-history/communication-history.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

import type { FirstContactHistoryPort } from './first-contact.ports.js';
import type { RecipientEvidence } from './first-contact.types.js';

const MESSAGE_SELECT = {
  id: true,
  emailAccountId: true,
  direction: true,
  fromAddress: true,
  to: true,
  cc: true,
  subject: true,
  sentAt: true,
  receivedAt: true,
  createdAt: true,
  bodyStatus: true,
  bodyTruncated: true,
  bodyCiphertext: true,
} as const;

type EvidenceMessage = {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  fromAddress: string;
  to: Prisma.JsonValue;
  cc: Prisma.JsonValue;
  subject: string;
  sentAt: Date | null;
  receivedAt: Date | null;
  bodyStatus: 'PARSED' | 'TRUNCATED' | 'UNAVAILABLE' | 'SKIPPED';
  bodyTruncated: boolean;
  bodyCiphertext: Uint8Array | null;
};

function messageMatches(
  message: {
    readonly direction: 'INBOUND' | 'OUTBOUND';
    readonly fromAddress: string;
    readonly to: Prisma.JsonValue;
    readonly cc: Prisma.JsonValue;
  },
  addresses: ReadonlySet<string>,
  domain: string,
  domainIsPublic: boolean,
): boolean {
  const domainMatches = (address: string): boolean => {
    if (domain === '' || domainIsPublic) return false;
    return domainOf(address) === domain;
  };

  if (message.direction === 'INBOUND') {
    const sender = normalizeAddress(message.fromAddress);

    return (
      sender !== null && (addresses.has(sender) || domainMatches(sender))
    );
  }

  const recipients = [
    ...normalizeParticipants(message.to),
    ...normalizeParticipants(message.cc),
  ];

  return recipients.some(
    (participant) =>
      addresses.has(participant.address) || domainMatches(participant.address),
  );
}

function bodyHash(message: EvidenceMessage): string | null {
  return message.bodyCiphertext === null
    ? null
    : createHash('sha256')
        .update(Buffer.from(message.bodyCiphertext))
        .digest('hex');
}

/**
 * Stable fingerprint of the authoritative messages that involve one company.
 * A new message, a changed body or a changed body status changes the hash, which
 * is how the send path detects that an eligibility decision may be stale.
 */
export function evidenceSignatureOf(
  messages: readonly EvidenceMessage[],
): string {
  const payload = messages
    .map((message) => ({
      id: message.id,
      direction: message.direction,
      subject: message.subject,
      sentAt: message.sentAt?.toISOString() ?? null,
      receivedAt: message.receivedAt?.toISOString() ?? null,
      bodyStatus: message.bodyStatus,
      bodyTruncated: message.bodyTruncated,
      bodyHash: bodyHash(message),
    }))
    .sort((left, right) => left.id.localeCompare(right.id));

  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/**
 * Adapter over the existing authoritative history, derived index and semantic
 * service.
 *
 * Eligibility uses one preloaded contract for the whole batch. The final send
 * check uses this adapter's authoritative evidence query instead: direct
 * inbound senders, index-confirmed threads and a bounded scan of messages
 * created after the last refresh. The derived index is never the sole source.
 */
@Injectable()
export class FirstContactHistoryAdapter implements FirstContactHistoryPort {
  constructor(
    private readonly prisma: PrismaService,
    private readonly history: CommunicationHistoryService,
    private readonly index: CommunicationHistoryIndexService,
  ) {}

  async rebuildIndex(): Promise<void> {
    await this.history.rebuildAll();
  }

  async getContract(researchId: string): Promise<CommunicationHistoryContract> {
    return this.history.getPreviousContactForResearch(researchId);
  }

  async getRecipientEvidence(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
    readonly since?: Date;
  }): Promise<RecipientEvidence> {
    const addresses = [
      ...new Set(
        input.addresses
          .map((address) => normalizeAddress(address))
          .filter((address): address is string => address !== null),
      ),
    ];
    const domain = normalizeDomain(input.domain) ?? '';
    const domainIsPublic = domain !== '' && isPublicMailDomain(domain);
    const addressSet = new Set(addresses);

    if (addresses.length === 0 && (domain === '' || domainIsPublic)) {
      return {
        signature: evidenceSignatureOf([]),
        messageIds: [],
        inboundCount: 0,
        outboundCount: 0,
        inboundBodyIncomplete: false,
      };
    }

    const rows = new Map<string, EvidenceMessage>();

    const add = (message: EvidenceMessage): void => {
      if (
        messageMatches(message, addressSet, domain, domainIsPublic)
      ) {
        rows.set(message.id, message);
      }
    };

    if (addresses.length > 0) {
      const directInbound = await this.prisma.communicationMessage.findMany({
        where: {
          direction: 'INBOUND',
          fromAddress: { in: addresses },
        },
        select: MESSAGE_SELECT,
      });

      for (const message of directInbound) add(message);
    }

    const indexConditions: Prisma.CommunicationThreadCounterpartyWhereInput[] =
      [];

    if (addresses.length > 0) {
      indexConditions.push({ address: { in: addresses } });
    }
    if (domain !== '' && !domainIsPublic) {
      indexConditions.push({ domain });
    }

    if (indexConditions.length > 0) {
      const indexRows =
        await this.prisma.communicationThreadCounterparty.findMany({
          where: { OR: indexConditions },
          select: { threadKey: true },
        });
      const threadKeys = [
        ...new Set(indexRows.map((row) => row.threadKey)),
      ].filter((key) => key !== '');

      if (threadKeys.length > 0) {
        const threadMessages = await this.prisma.communicationMessage.findMany({
          where: { threadKey: { in: threadKeys } },
          select: MESSAGE_SELECT,
        });

        for (const message of threadMessages) add(message);
      }
    }

    if (input.since !== undefined) {
      const recent = await this.prisma.communicationMessage.findMany({
        where: { createdAt: { gt: input.since } },
        select: MESSAGE_SELECT,
      });

      for (const message of recent) add(message);
    }

    const messages = [...rows.values()];
    const inbound = messages.filter(
      (message) => message.direction === 'INBOUND',
    );

    return {
      signature: evidenceSignatureOf(messages),
      messageIds: messages.map((message) => message.id).sort(),
      inboundCount: inbound.length,
      outboundCount: messages.length - inbound.length,
      inboundBodyIncomplete: inbound.some(
        (message) =>
          message.bodyStatus !== 'PARSED' ||
          message.bodyTruncated ||
          message.bodyCiphertext === null,
      ),
    };
  }

  async getPriorProducts(input: {
    readonly addresses: readonly string[];
    readonly domain: string;
  }): Promise<readonly string[]> {
    const addresses = [
      ...new Set(
        input.addresses
          .map((address) => normalizeAddress(address))
          .filter((address): address is string => address !== null),
      ),
    ];
    const domains = [
      ...new Set(
        [
          normalizeDomain(input.domain) ?? '',
          ...addresses.map((address) => domainOf(address) ?? ''),
        ].filter((domain) => domain !== ''),
      ),
    ];

    if (addresses.length === 0 && domains.length === 0) return [];

    const conditions: Prisma.ResearchFirstContactSendWhereInput[] = [];

    if (addresses.length > 0) {
      conditions.push({ recipientAddress: { in: addresses } });
    }
    if (domains.length > 0) {
      conditions.push({ recipientDomain: { in: domains } });
    }

    const rows = await this.prisma.researchFirstContactSend.findMany({
      where: {
        outcome: { in: ['SENT', 'UNCERTAIN'] },
        OR: conditions,
      },
      select: {
        execution: {
          select: {
            research: { select: { productId: true } },
          },
        },
      },
    });

    return [
      ...new Set(rows.map((row) => row.execution.research.productId)),
    ];
  }

  async indexThread(
    emailAccountId: string,
    threadKey: string,
  ): Promise<void> {
    await this.index.indexThreads(emailAccountId, [threadKey]);
  }

  async getMessageSenders(
    messageIds: readonly string[],
  ): Promise<Map<string, string>> {
    if (messageIds.length === 0) return new Map();

    const rows = await this.prisma.communicationMessage.findMany({
      where: { id: { in: [...messageIds] } },
      select: { id: true, fromAddress: true },
    });

    return new Map(rows.map((row) => [row.id, row.fromAddress]));
  }
}
