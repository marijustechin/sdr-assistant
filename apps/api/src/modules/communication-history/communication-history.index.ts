import {
  domainOf,
  normalizeAddress,
  normalizeParticipants,
} from './communication-history.addresses.js';
import type {
  CommunicationHistoryAccount,
  CommunicationHistoryMessage,
  CommunicationThreadCounterparty,
} from './communication-history.types.js';

type MutableRow = {
  emailAccountId: string;
  threadKey: string;
  address: string;
  domain: string;
  outboundCount: number;
  inboundCount: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
};

function messageTime(message: CommunicationHistoryMessage): Date {
  return message.receivedAt ?? message.sentAt ?? message.createdAt;
}

/**
 * Builds the entire normalized thread-level counterparty projection from the
 * authoritative messages. This function is pure and deterministic, so calling
 * it repeatedly over the same history is idempotent.
 */
export function buildCounterpartyRows(
  messages: readonly CommunicationHistoryMessage[],
  accounts: readonly CommunicationHistoryAccount[],
): CommunicationThreadCounterparty[] {
  const ownAddresses = new Map<string, Set<string>>();

  for (const account of accounts) {
    const address = normalizeAddress(account.emailAddress);
    if (address === null) continue;

    let set = ownAddresses.get(account.id);
    if (set === undefined) {
      set = new Set<string>();
      ownAddresses.set(account.id, set);
    }
    set.add(address);
  }

  const rows = new Map<string, MutableRow>();

  const add = (
    message: CommunicationHistoryMessage,
    address: string,
    direction: 'INBOUND' | 'OUTBOUND',
  ): void => {
    const normalized = normalizeAddress(address);
    if (normalized === null) return;
    if (ownAddresses.get(message.emailAccountId)?.has(normalized) === true) {
      return;
    }

    const domain = domainOf(normalized);
    if (domain === null) return;

    const threadKey = message.threadKey.trim();
    if (threadKey === '') return;

    const key = `${message.emailAccountId}\u0000${threadKey}\u0000${normalized}`;
    const at = messageTime(message);
    let row = rows.get(key);

    if (row === undefined) {
      row = {
        emailAccountId: message.emailAccountId,
        threadKey,
        address: normalized,
        domain,
        outboundCount: 0,
        inboundCount: 0,
        firstSeenAt: at,
        lastSeenAt: at,
      };
      rows.set(key, row);
    }

    if (direction === 'INBOUND') row.inboundCount += 1;
    else row.outboundCount += 1;

    if (at.getTime() < row.firstSeenAt.getTime()) row.firstSeenAt = at;
    if (at.getTime() > row.lastSeenAt.getTime()) row.lastSeenAt = at;
  };

  for (const message of messages) {
    if (message.direction === 'INBOUND') {
      add(message, message.fromAddress, 'INBOUND');
      continue;
    }

    const recipients = new Set<string>();
    for (const participant of normalizeParticipants(message.to)) {
      recipients.add(participant.address);
    }
    for (const participant of normalizeParticipants(message.cc)) {
      recipients.add(participant.address);
    }

    for (const address of recipients) {
      add(message, address, 'OUTBOUND');
    }
  }

  return [...rows.values()]
    .map((row) => ({ ...row }))
    .sort((left, right) => {
      const account = left.emailAccountId.localeCompare(right.emailAccountId);
      if (account !== 0) return account;
      const thread = left.threadKey.localeCompare(right.threadKey);
      if (thread !== 0) return thread;
      return left.address.localeCompare(right.address);
    });
}

/** Builds only the rows for the named account/thread pairs. */
export function buildCounterpartyRowsForThreads(
  messages: readonly CommunicationHistoryMessage[],
  accounts: readonly CommunicationHistoryAccount[],
  emailAccountId: string,
  threadKeys: readonly string[],
): CommunicationThreadCounterparty[] {
  const selected = new Set(threadKeys);

  return buildCounterpartyRows(
    messages.filter(
      (message) =>
        message.emailAccountId === emailAccountId &&
        selected.has(message.threadKey),
    ),
    accounts,
  );
}
