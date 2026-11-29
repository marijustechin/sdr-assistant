import {
  domainOf,
  isPublicMailDomain,
  normalizeAddress,
  normalizeDomain,
  normalizeParticipants,
} from './communication-history.addresses.js';
import type {
  AmbiguousAssociation,
  CommunicationHistoryAccount,
  CommunicationHistoryContract,
  CommunicationHistoryCoverage,
  CommunicationHistoryEvidence,
  CommunicationHistoryMessage,
  CommunicationHistoryResearch,
  CommunicationHistoryResearchCompany,
  CommunicationMessageLink,
  CommunicationThreadCounterparty,
  CommunicationThreadLink,
  PreviousContactCompany,
} from './communication-history.types.js';

type MatchMethod = 'PRIMARY' | 'ALTERNATIVE' | 'DOMAIN';

type CompanyMatch = {
  readonly index: number;
  readonly method: MatchMethod;
};

type Company = {
  readonly index: number;
  readonly id: string;
  readonly domain: string;
  readonly name: string;
  readonly primary: string | null;
  readonly alternatives: readonly string[];
};

type InternalLink = {
  readonly messageId: string;
  readonly emailAccountId: string;
  readonly threadKey: string;
  readonly direction: 'INBOUND' | 'OUTBOUND';
  readonly evidence: CommunicationHistoryEvidence;
  readonly via: 'DIRECT' | 'THREAD';
  readonly companyIndex: number;
};

type CompanyAccumulator = {
  readonly outbound: InternalLink[];
  readonly inbound: InternalLink[];
  ambiguous: boolean;
};

type ThreadStats = {
  readonly threadKey: string;
  readonly accountId: string;
  messageCount: number;
  outboundCount: number;
  inboundCount: number;
  firstMessageAt: Date | null;
  lastMessageAt: Date | null;
};

const COVERAGE_LIMITATIONS = [
  'Only synchronized mailbox messages are indexed; other mailboxes, unsynchronized periods and SMTP-only sends may be absent.',
  'No identified previous contact is not proof that a company has never been contacted.',
  'Thread-only association identifies the conversation, not the sender’s employment or commercial intent.',
  'Raw inbound replies are not classified as commercial responses.',
] as const;

function threadId(accountId: string, threadKey: string): string {
  return `${accountId}\u0000${threadKey}`;
}

function splitThreadId(value: string): {
  accountId: string;
  threadKey: string;
} {
  const separator = value.indexOf('\u0000');
  return {
    accountId: value.slice(0, separator),
    threadKey: value.slice(separator + 1),
  };
}

function messageTime(message: CommunicationHistoryMessage): Date {
  return message.receivedAt ?? message.sentAt ?? message.createdAt;
}

function evidenceFor(
  direction: 'INBOUND' | 'OUTBOUND',
  method: MatchMethod,
): CommunicationHistoryEvidence {
  if (direction === 'OUTBOUND') {
    if (method === 'PRIMARY') return 'OUTBOUND_EXACT_PRIMARY';
    if (method === 'ALTERNATIVE') return 'OUTBOUND_EXACT_ALTERNATIVE';
    return 'OUTBOUND_COMPANY_DOMAIN';
  }

  if (method === 'PRIMARY') return 'INBOUND_EXACT_PRIMARY';
  if (method === 'ALTERNATIVE') return 'INBOUND_EXACT_ALTERNATIVE';
  return 'INBOUND_COMPANY_DOMAIN';
}

function buildMatcher(
  companies: readonly CommunicationHistoryResearchCompany[],
): {
  companies: Company[];
  match(address: string): Map<number, MatchMethod>;
} {
  const normalizedCompanies: Company[] = companies.map((company, index) => ({
    index,
    id: company.id,
    domain:
      normalizeDomain(company.domain) ?? company.domain.trim().toLowerCase(),
    name: company.companyName,
    primary: normalizeAddress(company.primaryEmail),
    alternatives: company.alternativeEmails
      .map(normalizeAddress)
      .filter((value): value is string => value !== null),
  }));

  const byEmail = new Map<string, CompanyMatch[]>();
  const byDomain = new Map<string, number[]>();

  const addEmail = (
    address: string | null,
    method: MatchMethod,
    index: number,
  ): void => {
    if (address === null) return;

    const matches = byEmail.get(address) ?? [];
    if (!matches.some((match) => match.index === index)) {
      matches.push({ index, method });
    }
    byEmail.set(address, matches);
  };

  for (const company of normalizedCompanies) {
    addEmail(company.primary, 'PRIMARY', company.index);
    for (const address of company.alternatives) {
      addEmail(address, 'ALTERNATIVE', company.index);
    }

    if (company.domain !== '' && !isPublicMailDomain(company.domain)) {
      const matches = byDomain.get(company.domain) ?? [];
      if (!matches.includes(company.index)) matches.push(company.index);
      byDomain.set(company.domain, matches);
    }
  }

  return {
    companies: normalizedCompanies,
    match(address: string): Map<number, MatchMethod> {
      const normalized = normalizeAddress(address);
      const result = new Map<number, MatchMethod>();
      if (normalized === null) return result;

      for (const match of byEmail.get(normalized) ?? []) {
        result.set(match.index, match.method);
      }

      const domain = domainOf(normalized);
      if (domain !== null && !isPublicMailDomain(domain)) {
        for (const index of byDomain.get(domain) ?? []) {
          if (!result.has(index)) result.set(index, 'DOMAIN');
        }
      }

      return result;
    },
  };
}

/**
 * Derives research-specific previous-contact associations from authoritative
 * messages plus the persisted thread index.
 *
 * Direct sender identity wins for inbound mail. Thread fallback is used only
 * when the thread has exactly one outbound company. A multi-company thread is
 * preserved as an ambiguity and never silently assigned to one company. A
 * thread-only reply is associated with the conversation, never with an
 * employee identity.
 */
export function derivePreviousContact(input: {
  readonly research: CommunicationHistoryResearch;
  readonly messages: readonly CommunicationHistoryMessage[];
  readonly accounts: readonly CommunicationHistoryAccount[];
  readonly rows: readonly CommunicationThreadCounterparty[];
}): CommunicationHistoryContract {
  const matcher = buildMatcher(input.research.companies);
  const accumulators: CompanyAccumulator[] = Array.from(
    { length: matcher.companies.length },
    () => ({ outbound: [], inbound: [], ambiguous: false }),
  );

  const ownByAccount = new Map<string, Set<string>>();
  for (const account of input.accounts) {
    const address = normalizeAddress(account.emailAddress);
    if (address === null) continue;
    const set = ownByAccount.get(account.id) ?? new Set<string>();
    set.add(address);
    ownByAccount.set(account.id, set);
  }

  const threads = new Map<string, ThreadStats>();

  for (const message of input.messages) {
    const key = threadId(message.emailAccountId, message.threadKey);
    let thread = threads.get(key);

    if (thread === undefined) {
      thread = {
        threadKey: message.threadKey,
        accountId: message.emailAccountId,
        messageCount: 0,
        outboundCount: 0,
        inboundCount: 0,
        firstMessageAt: null,
        lastMessageAt: null,
      };
      threads.set(key, thread);
    }

    thread.messageCount += 1;
    if (message.direction === 'OUTBOUND') thread.outboundCount += 1;
    else thread.inboundCount += 1;

    const at = messageTime(message);
    if (
      thread.firstMessageAt === null ||
      at.getTime() < thread.firstMessageAt.getTime()
    ) {
      thread.firstMessageAt = at;
    }
    if (
      thread.lastMessageAt === null ||
      at.getTime() > thread.lastMessageAt.getTime()
    ) {
      thread.lastMessageAt = at;
    }
  }

  const outboundCompaniesByThread = new Map<string, Set<number>>();
  const associatedCompaniesByThread = new Map<string, Set<number>>();

  const addCompanyToThread = (
    key: string,
    companyIndex: number,
    outbound: boolean,
  ): void => {
    const associated =
      associatedCompaniesByThread.get(key) ?? new Set<number>();
    associated.add(companyIndex);
    associatedCompaniesByThread.set(key, associated);

    if (!outbound) return;

    const outgoing = outboundCompaniesByThread.get(key) ?? new Set<number>();
    outgoing.add(companyIndex);
    outboundCompaniesByThread.set(key, outgoing);
  };

  // The persisted index is the thread-level source for company membership.
  for (const row of input.rows) {
    if (row.outboundCount <= 0) continue;

    const key = threadId(row.emailAccountId, row.threadKey);
    for (const [index] of matcher.match(row.address)) {
      addCompanyToThread(key, index, true);
    }
  }

  // Outbound messages are also authoritative evidence; process them before
  // inbound mail so thread fallback has a complete company set.
  for (const message of input.messages) {
    if (message.direction !== 'OUTBOUND') continue;

    const key = threadId(message.emailAccountId, message.threadKey);
    const own = ownByAccount.get(message.emailAccountId) ?? new Set<string>();
    const recipients = new Set<string>();
    for (const participant of normalizeParticipants(message.to)) {
      if (!own.has(participant.address)) recipients.add(participant.address);
    }
    for (const participant of normalizeParticipants(message.cc)) {
      if (!own.has(participant.address)) recipients.add(participant.address);
    }

    const matches = new Map<number, MatchMethod>();
    for (const address of recipients) {
      for (const [index, method] of matcher.match(address)) {
        if (!matches.has(index)) matches.set(index, method);
      }
    }

    for (const [index, method] of matches) {
      addCompanyToThread(key, index, true);
      accumulators[index].outbound.push({
        messageId: message.id,
        emailAccountId: message.emailAccountId,
        threadKey: message.threadKey,
        direction: 'OUTBOUND',
        evidence: evidenceFor('OUTBOUND', method),
        via: 'DIRECT',
        companyIndex: index,
      });
    }
  }

  const ambiguousAssociations: AmbiguousAssociation[] = [];
  const ambiguousCompanies = new Set<number>();
  const ambiguousThreads = new Set<string>();
  const ambiguousInboundMessages = new Set<string>();

  for (const [key, companies] of outboundCompaniesByThread) {
    if (companies.size <= 1) continue;

    const { threadKey } = splitThreadId(key);
    ambiguousThreads.add(key);
    for (const index of companies) ambiguousCompanies.add(index);
    ambiguousAssociations.push({
      kind: 'MULTI_COMPANY_THREAD',
      threadKey,
      messageId: null,
      companies: [...companies]
        .sort((left, right) => left - right)
        .map((index) => matcher.companies[index]?.domain ?? 'unknown'),
    });

    for (const message of input.messages) {
      if (
        message.emailAccountId === splitThreadId(key).accountId &&
        message.threadKey === threadKey &&
        message.direction === 'INBOUND'
      ) {
        ambiguousInboundMessages.add(message.id);
      }
    }
  }

  let associatedInboundCount = 0;
  let unresolvedInboundCount = 0;

  for (const message of input.messages) {
    if (message.direction !== 'INBOUND') continue;

    const key = threadId(message.emailAccountId, message.threadKey);
    const threadCompanies = outboundCompaniesByThread.get(key) ?? new Set<number>();
    const threadHasSeveralCompanies = threadCompanies.size > 1;
    const own = ownByAccount.get(message.emailAccountId) ?? new Set<string>();
    const sender = normalizeAddress(message.fromAddress);
    const direct =
      sender !== null && !own.has(sender)
        ? matcher.match(sender)
        : new Map<number, MatchMethod>();

    if (direct.size > 1) {
      ambiguousThreads.add(key);
      ambiguousInboundMessages.add(message.id);
      for (const index of direct.keys()) {
        ambiguousCompanies.add(index);
        addCompanyToThread(key, index, false);
      }
      ambiguousAssociations.push({
        kind: 'MULTIPLE_DIRECT_COMPANIES',
        threadKey: message.threadKey,
        messageId: message.id,
        companies: [...direct.keys()]
          .sort((left, right) => left - right)
          .map((index) => matcher.companies[index]?.domain ?? 'unknown'),
      });
      unresolvedInboundCount += 1;
      continue;
    }

    if (direct.size === 1) {
      const index = [...direct.keys()][0] as number;
      const method = direct.get(index) ?? 'DOMAIN';
      const conflict =
        threadCompanies.size === 1 && !threadCompanies.has(index);

      accumulators[index].inbound.push({
        messageId: message.id,
        emailAccountId: message.emailAccountId,
        threadKey: message.threadKey,
        direction: 'INBOUND',
        evidence: evidenceFor('INBOUND', method),
        via: 'DIRECT',
        companyIndex: index,
      });
      addCompanyToThread(key, index, false);
      associatedInboundCount += 1;

      if (threadHasSeveralCompanies) {
        ambiguousInboundMessages.add(message.id);
        ambiguousCompanies.add(index);
      }

      if (conflict) {
        ambiguousThreads.add(key);
        ambiguousInboundMessages.add(message.id);
        ambiguousCompanies.add(index);
        for (const other of threadCompanies) ambiguousCompanies.add(other);
        ambiguousAssociations.push({
          kind: 'DIRECT_THREAD_CONFLICT',
          threadKey: message.threadKey,
          messageId: message.id,
          companies: [
            ...new Set([...direct.keys(), ...threadCompanies]),
          ]
            .sort((left, right) => left - right)
            .map((companyIndex) => matcher.companies[companyIndex]?.domain ?? 'unknown'),
        });
      }

      continue;
    }

    if (threadCompanies.size === 1) {
      const index = [...threadCompanies][0] as number;
      accumulators[index].inbound.push({
        messageId: message.id,
        emailAccountId: message.emailAccountId,
        threadKey: message.threadKey,
        direction: 'INBOUND',
        evidence: 'THREAD_FALLBACK',
        via: 'THREAD',
        companyIndex: index,
      });
      addCompanyToThread(key, index, false);
      associatedInboundCount += 1;
      continue;
    }

    if (threadHasSeveralCompanies) {
      ambiguousInboundMessages.add(message.id);
      for (const index of threadCompanies) ambiguousCompanies.add(index);
    }

    unresolvedInboundCount += 1;
  }

  const toMessageLink = (link: InternalLink): CommunicationMessageLink => ({
    messageId: link.messageId,
    threadKey: link.threadKey,
    direction: link.direction,
    evidence: link.evidence,
    via: link.via,
    affiliationInferred: false,
    threadAmbiguous: ambiguousThreads.has(
      threadId(link.emailAccountId, link.threadKey),
    ),
  });

  const toThreadLink = (key: string): CommunicationThreadLink | null => {
    const thread = threads.get(key);
    if (thread === undefined) return null;

    const companies = [
      ...(associatedCompaniesByThread.get(key) ?? new Set<number>()),
    ]
      .map((index) => matcher.companies[index]?.domain ?? 'unknown')
      .sort();

    return {
      threadKey: thread.threadKey,
      messageCount: thread.messageCount,
      outboundCount: thread.outboundCount,
      inboundCount: thread.inboundCount,
      companies,
      ambiguous: companies.length > 1 || ambiguousThreads.has(key),
      firstMessageAt: thread.firstMessageAt?.toISOString() ?? null,
      lastMessageAt: thread.lastMessageAt?.toISOString() ?? null,
    };
  };

  const companies: PreviousContactCompany[] = [];
  let identifiedOutboundCompanyCount = 0;
  let associatedInboundCompanyCount = 0;
  let unambiguousAssociatedInboundCompanyCount = 0;
  let noIdentifiedContactCompanyCount = 0;

  for (const company of matcher.companies) {
    const accumulator = accumulators[company.index] as CompanyAccumulator;
    const outboundLinks = accumulator.outbound
      .slice()
      .sort((left, right) => left.messageId.localeCompare(right.messageId));
    const inboundLinks = accumulator.inbound
      .slice()
      .sort((left, right) => left.messageId.localeCompare(right.messageId));
    const outboundThreadKeys = new Set(
      outboundLinks.map((link) =>
        threadId(link.emailAccountId, link.threadKey),
      ),
    );
    const inboundThreadKeys = new Set(
      inboundLinks.map((link) =>
        threadId(link.emailAccountId, link.threadKey),
      ),
    );
    const outboundIdentified = outboundLinks.length > 0;
    const inboundIdentified = inboundLinks.length > 0;

    if (outboundIdentified) identifiedOutboundCompanyCount += 1;
    if (inboundIdentified) associatedInboundCompanyCount += 1;
    if (
      inboundIdentified &&
      inboundLinks.some(
        (link) =>
          !ambiguousThreads.has(
            threadId(link.emailAccountId, link.threadKey),
          ),
      )
    ) {
      unambiguousAssociatedInboundCompanyCount += 1;
    }
    if (!outboundIdentified && !inboundIdentified) {
      noIdentifiedContactCompanyCount += 1;
    }

    companies.push({
      company: {
        id: company.id,
        domain: company.domain,
        name: company.name,
      },
      previousOutbound: {
        identified: outboundIdentified,
        messages: outboundLinks.map(toMessageLink),
        threads: [...outboundThreadKeys]
          .map(toThreadLink)
          .filter((value): value is CommunicationThreadLink => value !== null),
      },
      associatedInbound: {
        identified: inboundIdentified,
        messages: inboundLinks.map(toMessageLink),
        threads: [...inboundThreadKeys]
          .map(toThreadLink)
          .filter((value): value is CommunicationThreadLink => value !== null),
        classification: 'ASSOCIATED_RAW_INBOUND',
        affiliationInferred: false,
      },
      ambiguous:
        accumulator.ambiguous || ambiguousCompanies.has(company.index),
      noIdentifiedContact: !outboundIdentified && !inboundIdentified,
    });
  }

  const times = input.messages.map(messageTime);
  const firstMessageAt =
    times.length === 0
      ? null
      : new Date(
          Math.min(...times.map((time) => time.getTime())),
        ).toISOString();
  const lastMessageAt =
    times.length === 0
      ? null
      : new Date(
          Math.max(...times.map((time) => time.getTime())),
        ).toISOString();

  const rawInboundCount = input.messages.filter(
    (message) => message.direction === 'INBOUND',
  ).length;

  const coverage: CommunicationHistoryCoverage = {
    messageCount: input.messages.length,
    threadCount: threads.size,
    accountCount: new Set(input.messages.map((message) => message.emailAccountId))
      .size,
    outboundCount: input.messages.length - rawInboundCount,
    inboundCount: rawInboundCount,
    firstMessageAt,
    lastMessageAt,
    rawInboundCount,
    associatedRawInboundCount: associatedInboundCount,
    unresolvedRawInboundCount: unresolvedInboundCount,
    ambiguousInboundCount: ambiguousInboundMessages.size,
    commercialResponseClassification: 'NOT_CLASSIFIED',
    commercialResponseCount: null,
    limitations: COVERAGE_LIMITATIONS,
    absenceIsNotProof: true,
  };

  return {
    researchId: input.research.id,
    coverage,
    companies,
    identifiedOutboundCompanyCount,
    associatedInboundCompanyCount,
    unambiguousAssociatedInboundCompanyCount,
    noIdentifiedContactCompanyCount,
    ambiguousAssociationCount: ambiguousAssociations.length,
    ambiguousMessageCount: ambiguousInboundMessages.size,
    ambiguousThreadCount: ambiguousThreads.size,
    ambiguousCompanyCount: ambiguousCompanies.size,
    ambiguousAssociations,
    absenceIsNotProof: true,
  };
}
