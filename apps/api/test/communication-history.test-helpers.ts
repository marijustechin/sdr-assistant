import type { CommunicationHistoryStore } from '../src/modules/communication-history/communication-history.store.js';
import type {
  CommunicationHistoryAccount,
  CommunicationHistoryMessage,
  CommunicationHistoryParticipant,
  CommunicationHistoryResearch,
  CommunicationHistoryResearchCompany,
  CommunicationThreadCounterparty,
} from '../src/modules/communication-history/communication-history.types.js';

export function testAccount(
  id = 'account-1',
  emailAddress = 'owner@example.test',
): CommunicationHistoryAccount {
  return { id, emailAddress };
}

export function testCompany(
  index: number,
  overrides: Partial<CommunicationHistoryResearchCompany> = {},
): CommunicationHistoryResearchCompany {
  const domain = `company-${index}.test`;

  return {
    id: `company-${index}`,
    domain,
    companyName: `Company ${index}`,
    primaryEmail: `sales@${domain}`,
    alternativeEmails: [],
    ...overrides,
  };
}

export function testResearch(
  id: string,
  companies: readonly CommunicationHistoryResearchCompany[],
): CommunicationHistoryResearch {
  return { id, companies };
}

export function testMessage(input: {
  id: string;
  accountId?: string;
  threadKey: string;
  direction: 'INBOUND' | 'OUTBOUND';
  from: string;
  to?: readonly string[];
  cc?: readonly string[];
  at?: Date;
}): CommunicationHistoryMessage {
  const accountId = input.accountId ?? 'account-1';
  const at = input.at ?? new Date('2026-11-01T10:00:00.000Z');
  const participants = (addresses: readonly string[]): CommunicationHistoryParticipant[] =>
    addresses.map((address) => ({ name: null, address }));

  return {
    id: input.id,
    emailAccountId: accountId,
    threadKey: input.threadKey,
    direction: input.direction,
    fromAddress: input.from,
    to: participants(input.to ?? []),
    cc: participants(input.cc ?? []),
    sentAt: input.direction === 'OUTBOUND' ? at : null,
    receivedAt: input.direction === 'INBOUND' ? at : null,
    createdAt: at,
  };
}

function cloneRow(
  row: CommunicationThreadCounterparty,
): CommunicationThreadCounterparty {
  return {
    ...row,
    firstSeenAt: new Date(row.firstSeenAt),
    lastSeenAt: new Date(row.lastSeenAt),
  };
}

/** In-memory persistence for focused index and contract tests. */
export class InMemoryCommunicationHistoryStore
  implements CommunicationHistoryStore
{
  public accounts: CommunicationHistoryAccount[] = [];
  public messages: CommunicationHistoryMessage[] = [];
  public rows: CommunicationThreadCounterparty[] = [];
  private readonly researches = new Map<string, CommunicationHistoryResearch>();

  seedAccount(account: CommunicationHistoryAccount): void {
    this.accounts.push(account);
  }

  seedMessage(message: CommunicationHistoryMessage): void {
    this.messages.push(message);
  }

  seedResearch(research: CommunicationHistoryResearch): void {
    this.researches.set(research.id, research);
  }

  async loadAccounts(): Promise<CommunicationHistoryAccount[]> {
    return this.accounts.map((account) => ({ ...account }));
  }

  async loadMessages(): Promise<CommunicationHistoryMessage[]> {
    return this.messages;
  }

  async loadMessagesForAccount(
    emailAccountId: string,
  ): Promise<CommunicationHistoryMessage[]> {
    return this.messages.filter(
      (message) => message.emailAccountId === emailAccountId,
    );
  }

  async loadMessagesForThreads(
    emailAccountId: string,
    threadKeys: readonly string[],
  ): Promise<CommunicationHistoryMessage[]> {
    const selected = new Set(threadKeys);

    return this.messages.filter(
      (message) =>
        message.emailAccountId === emailAccountId &&
        selected.has(message.threadKey),
    );
  }

  async loadResearch(
    researchId: string,
  ): Promise<CommunicationHistoryResearch | null> {
    return this.researches.get(researchId) ?? null;
  }

  async loadIndexRows(): Promise<CommunicationThreadCounterparty[]> {
    return this.rows.map(cloneRow);
  }

  async listMessageAccountIds(): Promise<string[]> {
    return [...new Set(this.messages.map((message) => message.emailAccountId))];
  }

  async listIndexedAccountIds(): Promise<string[]> {
    return [...new Set(this.rows.map((row) => row.emailAccountId))];
  }

  async replaceAll(
    rows: readonly CommunicationThreadCounterparty[],
  ): Promise<void> {
    this.rows = rows.map(cloneRow);
  }

  async replaceAccount(
    emailAccountId: string,
    rows: readonly CommunicationThreadCounterparty[],
  ): Promise<void> {
    this.rows = [
      ...this.rows.filter((row) => row.emailAccountId !== emailAccountId),
      ...rows.map(cloneRow),
    ];
  }

  async replaceThreads(
    emailAccountId: string,
    threadKeys: readonly string[],
    rows: readonly CommunicationThreadCounterparty[],
  ): Promise<void> {
    const selected = new Set(threadKeys);
    this.rows = [
      ...this.rows.filter(
        (row) =>
          row.emailAccountId !== emailAccountId ||
          !selected.has(row.threadKey),
      ),
      ...rows.map(cloneRow),
    ];
  }

  row(
    emailAccountId: string,
    threadKey: string,
    address: string,
  ): CommunicationThreadCounterparty | undefined {
    return this.rows.find(
      (row) =>
        row.emailAccountId === emailAccountId &&
        row.threadKey === threadKey &&
        row.address === address,
    );
  }
}
