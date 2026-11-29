import { createHash } from 'node:crypto';

/**
 * Canonical Message-ID form used for identity, In-Reply-To and References
 * matching. Message-IDs are compared exactly after trimming whitespace and the
 * optional angle brackets; the local part is not case-folded.
 */
export function canonicalizeMessageId(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== 'string') return null;

  const trimmed = raw.trim();
  if (trimmed === '') return null;

  const bracketed = /<([^<>]+)>/.exec(trimmed);
  const value = (bracketed?.[1] ?? trimmed).trim();

  return value === '' ? null : value;
}

export function canonicalizeReferences(
  raw: readonly string[],
  maxReferences: number,
): string[] {
  const seen = new Set<string>();

  for (const value of raw) {
    const canonical = canonicalizeMessageId(value);
    if (canonical !== null) seen.add(canonical);
    if (seen.size >= maxReferences) break;
  }

  return [...seen];
}

export type IdentityInput = {
  readonly messageId: string | null;
  readonly fromAddress: string;
  readonly toAddresses: readonly string[];
  readonly subject: string;
  readonly sentAt: Date | null;
  readonly sizeBytes: number | null;
  /**
   * Used only when every header field is empty, so two unrelated headerless
   * messages do not collapse into one identity.
   */
  readonly fallbackLocation: string;
};

/**
 * `mid:<Canonical Message-ID>` is the strong identity. A message without a
 * Message-ID receives a stable synthetic identity from its headers; if those
 * are empty too, the mailbox location keeps the identity unique.
 */
export function buildIdentityKey(input: IdentityInput): string {
  const canonicalMessageId = canonicalizeMessageId(input.messageId);

  if (canonicalMessageId !== null) {
    return `mid:${canonicalMessageId}`;
  }

  const headerFingerprint = [
    input.fromAddress,
    input.toAddresses.join(','),
    input.subject,
    input.sentAt?.toISOString() ?? '',
    input.sizeBytes === null ? '' : String(input.sizeBytes),
  ].join('\u0000');

  const fallback =
    headerFingerprint.replaceAll('\u0000', '').trim() === ''
      ? input.fallbackLocation
      : '';

  return `gen:${createHash('sha256')
    .update(`${headerFingerprint}\u0000${fallback}`)
    .digest('hex')}`;
}

/**
 * Root of References, else In-Reply-To, else this message's own canonical
 * Message-ID, else its synthetic identity. The thread key never carries the
 * `mid:` identity prefix, so a root message and a reply that references it
 * produce the same value.
 */
export function buildThreadKey(
  identityKey: string,
  ownMessageId: string | null,
  inReplyTo: string | null,
  references: readonly string[],
): string {
  const root = references[0];
  if (root !== undefined && root !== '') return root;
  if (inReplyTo !== null && inReplyTo !== '') return inReplyTo;
  return ownMessageId ?? identityKey;
}
