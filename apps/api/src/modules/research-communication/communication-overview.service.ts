import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';

export type CommunicationOverviewMailbox = {
  readonly emailAccountId: string;
  readonly emailAddress: string;
  readonly status: 'IDLE' | 'RUNNING' | 'FAILED' | 'NOT_SYNCED';
  readonly running: boolean;
  readonly lastSuccessAt: string | null;
  readonly failureCode: string | null;
};

export type CommunicationOverviewResearch = {
  readonly researchId: string;
  readonly emailsSent: number;
  readonly repliedCompanies: number;
  readonly interestedCompanies: number;
  readonly communicationStarted: boolean;
};

export type CommunicationOverview = {
  readonly summary: {
    readonly emailsSent: number;
    readonly repliedCompanies: number;
    readonly interestedCompanies: number;
  };
  readonly researches: readonly CommunicationOverviewResearch[];
  readonly mailboxes: readonly CommunicationOverviewMailbox[];
  readonly lastCheckAt: string | null;
  readonly allCheckedAt: string | null;
  readonly checkTimesDiffer: boolean;
};

function companyKey(input: {
  readonly domain: string;
  readonly recipientId: string;
}): string {
  const domain = input.domain.trim().toLowerCase();
  return domain === '' ? `recipient:${input.recipientId}` : domain;
}

/**
 * Read-only aggregate of Communication results across all researches.
 *
 * It reads the same persisted recipient/reply state the research page already
 * shows; it does not start a synchronization, call a provider or send mail.
 * "Emails sent" is the number of recipients whose delivery attempt was accepted
 * by SMTP. "Replied" and "Interested" count distinct companies by their
 * company domain, so one company replying in two researches is still one
 * company in the global summary.
 */
@Injectable()
export class CommunicationOverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(): Promise<CommunicationOverview> {
    const now = new Date();
    const [researches, sentGroups, executions, replies, accounts] =
      await Promise.all([
        this.prisma.research.findMany({ select: { id: true } }),
        this.prisma.researchRecipient.groupBy({
          by: ['researchId'],
          where: { status: 'SENT' },
          _count: { _all: true },
        }),
        this.prisma.researchFirstContactExecution.findMany({
          select: { researchId: true },
        }),
        this.prisma.communicationReply.findMany({
          select: {
            researchId: true,
            category: true,
            send: {
              select: {
                recipient: {
                  select: { id: true, domain: true },
                },
              },
            },
          },
        }),
        this.prisma.emailAccount.findMany({
          where: { enabled: true },
          select: { id: true, emailAddress: true },
        }),
      ]);

    const sentByResearch = new Map(
      sentGroups.map((group) => [group.researchId, group._count._all]),
    );
    const executionResearchIds = new Set(
      executions.map((execution) => execution.researchId),
    );

    const repliesByResearch = new Map<
      string,
      { replied: Set<string>; interested: Set<string>; count: number }
    >();
    const globalReplied = new Set<string>();
    const globalInterested = new Set<string>();

    for (const reply of replies) {
      const company = companyKey({
        domain: reply.send.recipient.domain,
        recipientId: reply.send.recipient.id,
      });
      const entry = repliesByResearch.get(reply.researchId) ?? {
        replied: new Set<string>(),
        interested: new Set<string>(),
        count: 0,
      };

      entry.replied.add(company);
      entry.count += 1;
      globalReplied.add(company);

      if (reply.category === 'INTERESTED') {
        entry.interested.add(company);
        globalInterested.add(company);
      }

      repliesByResearch.set(reply.researchId, entry);
    }

    const researchesSummary = researches
      .map((research) => {
        const emailsSent = sentByResearch.get(research.id) ?? 0;
        const replyEntry = repliesByResearch.get(research.id);
        const repliedCompanies = replyEntry?.replied.size ?? 0;
        const interestedCompanies = replyEntry?.interested.size ?? 0;

        return {
          researchId: research.id,
          emailsSent,
          repliedCompanies,
          interestedCompanies,
          communicationStarted:
            emailsSent > 0 ||
            (replyEntry?.count ?? 0) > 0 ||
            executionResearchIds.has(research.id),
        };
      })
      .sort((left, right) => left.researchId.localeCompare(right.researchId));

    const mailboxStates =
      accounts.length === 0
        ? []
        : await this.prisma.mailboxSyncAccount.findMany({
            where: { emailAccountId: { in: accounts.map((a) => a.id) } },
            select: {
              emailAccountId: true,
              status: true,
              lastSuccessAt: true,
              leaseUntil: true,
              failureCode: true,
            },
          });
    const stateByAccount = new Map(
      mailboxStates.map((state) => [state.emailAccountId, state]),
    );

    const mailboxes: CommunicationOverviewMailbox[] = accounts.map((account) => {
      const state = stateByAccount.get(account.id);
      const running =
        state?.status === 'RUNNING' ||
        (state?.leaseUntil !== null &&
          state?.leaseUntil !== undefined &&
          state.leaseUntil.getTime() > now.getTime());

      return {
        emailAccountId: account.id,
        emailAddress: account.emailAddress,
        status: state?.status ?? 'NOT_SYNCED',
        running,
        lastSuccessAt: state?.lastSuccessAt?.toISOString() ?? null,
        failureCode: state?.failureCode ?? null,
      };
    });

    const successTimes = mailboxes
      .map((mailbox) => mailbox.lastSuccessAt)
      .filter((value): value is string => value !== null);
    const lastCheckAt =
      successTimes.length === 0
        ? null
        : successTimes.reduce((latest, value) =>
            Date.parse(value) > Date.parse(latest) ? value : latest,
          );
    const allCheckedAt =
      mailboxes.length > 0 && successTimes.length === mailboxes.length
        ? successTimes.reduce((earliest, value) =>
            Date.parse(value) < Date.parse(earliest) ? value : earliest,
          )
        : null;
    const checkTimesDiffer = new Set(successTimes).size > 1;

    return {
      summary: {
        emailsSent: [...sentByResearch.values()].reduce(
          (total, count) => total + count,
          0,
        ),
        repliedCompanies: globalReplied.size,
        interestedCompanies: globalInterested.size,
      },
      researches: researchesSummary,
      mailboxes,
      lastCheckAt,
      allCheckedAt,
      checkTimesDiffer,
    };
  }
}
