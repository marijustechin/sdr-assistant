import {
  domainOf,
  isPublicMailDomain,
  normalizeAddress,
  normalizeDomain,
} from './communication-history.addresses.js';

export type ReplySendCandidate = {
  readonly id: string;
  readonly rfcMessageId: string;
  readonly recipientAddress: string;
  readonly recipientDomain: string;
  readonly alternativeEmails: readonly string[];
};

export type ReplyMessageCandidate = {
  readonly id: string;
  readonly fromAddress: string;
  readonly inReplyTo: string | null;
  readonly references: readonly string[];
  readonly threadKey: string;
};

function canonical(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/^<|>$/g, '');
}

function senderMatches(
  send: ReplySendCandidate,
  senderAddress: string,
): boolean {
  const sender = normalizeAddress(senderAddress);
  if (sender === null) return false;

  const recipient = normalizeAddress(send.recipientAddress);
  const alternatives = send.alternativeEmails
    .map((address) => normalizeAddress(address))
    .filter((address): address is string => address !== null);

  if (sender === recipient || alternatives.includes(sender)) return true;

  const senderDomain = domainOf(sender);
  if (senderDomain === null || isPublicMailDomain(senderDomain)) return false;

  const domain = normalizeDomain(send.recipientDomain);
  const recipientDomain = recipient === null ? null : domainOf(recipient);

  return (
    (domain !== null && senderDomain === domain) ||
    (recipientDomain !== null && senderDomain === recipientDomain)
  );
}

/**
 * Links one inbound message to exactly one first-contact send.
 *
 * The thread headers are authoritative. The sender must also belong to the
 * send's recipient identity; otherwise the message stays unlinked. A message
 * that matches more than one send is ambiguous and is never attached to a
 * research.
 */
export function matchReplyToSend(input: {
  readonly sends: readonly ReplySendCandidate[];
  readonly message: ReplyMessageCandidate;
}): ReplySendCandidate | null {
  const references = new Set<string>();

  for (const value of [
    input.message.inReplyTo,
    ...input.message.references,
    input.message.threadKey,
  ]) {
    const id = canonical(value);
    if (id !== '') references.add(id);
  }

  if (references.size === 0) return null;

  const matches = new Map<string, ReplySendCandidate>();

  for (const send of input.sends) {
    const id = canonical(send.rfcMessageId);
    if (id === '' || !references.has(id)) continue;
    matches.set(send.id, send);
  }

  if (matches.size !== 1) return null;

  const send = [...matches.values()][0];
  if (send === undefined) return null;

  return senderMatches(send, input.message.fromAddress) ? send : null;
}
