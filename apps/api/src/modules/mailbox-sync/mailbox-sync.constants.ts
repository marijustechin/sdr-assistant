import type { MailboxSyncOptions } from './mailbox-sync.types.js';

/**
 * Bounded acquisition defaults. The lookback is the accepted product decision
 * (24 months); the remaining limits bound one chunk, one body and one message's
 * metadata.
 */
export const MAILBOX_SYNC_DEFAULTS = {
  inboxBodyLookbackMonths: 24,
  chunkSize: 20,
  maxBodyBytes: 512 * 1024,
  leaseMs: 10 * 60 * 1000,
  maxAttachments: 50,
  maxReferences: 20,
  maxParticipants: 50,
  maxSubjectChars: 2_000,
} as const;

export const INBOX_BODY_LOOKBACK_ENV = 'MAILBOX_INBOX_BODY_LOOKBACK_MONTHS';

function parseLookbackMonths(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') {
    return MAILBOX_SYNC_DEFAULTS.inboxBodyLookbackMonths;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value < 1 || value > 120) {
    return MAILBOX_SYNC_DEFAULTS.inboxBodyLookbackMonths;
  }

  return value;
}

/** Production options. Tests construct options directly with a fixed clock. */
export function defaultMailboxSyncOptions(
  env: NodeJS.ProcessEnv = process.env,
): MailboxSyncOptions {
  return {
    ...MAILBOX_SYNC_DEFAULTS,
    inboxBodyLookbackMonths: parseLookbackMonths(env[INBOX_BODY_LOOKBACK_ENV]),
    now: () => new Date(),
  };
}
