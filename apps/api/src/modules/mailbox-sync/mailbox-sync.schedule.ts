import type { MailboxAccountState } from './mailbox-sync.types.js';

/**
 * Global scheduling policy for mailbox synchronization. The frequency is a
 * registry setting; the per-account due decision is derived from it and the
 * existing sync state, so no per-account calendar is stored.
 */
export const MAILBOX_SYNC_FREQUENCY_KEY =
  'communication.mailboxSync.frequencyPerDay';

export const MAILBOX_SYNC_DEFAULT_FREQUENCY_PER_DAY = 2;

export const MAILBOX_SYNC_TICK_MS = 60_000;

const DAY_MS = 24 * 60 * 60 * 1000;
const SHORT_RETRY_MS = 15 * 60 * 1000;
const LONG_RETRY_MS = 6 * 60 * 60 * 1000;

/**
 * Failures that retrying soon cannot fix. They receive a long backoff so a
 * broken credential or TLS configuration does not hammer the provider. A
 * manual action still starts immediately.
 */
const LONG_RETRY_CODES = new Set([
  'AUTHENTICATION_FAILED',
  'TLS_FAILURE',
  'INVALID_CONFIGURATION',
  'UNSAFE_DESTINATION',
  'CREDENTIAL_UNAVAILABLE',
  'CONFIGURATION_CHANGED',
  'ACCOUNT_DISABLED',
  'INBOX_NOT_FOUND',
]);

export function normalizedFrequencyPerDay(value: number): number {
  if (!Number.isFinite(value)) {
    return MAILBOX_SYNC_DEFAULT_FREQUENCY_PER_DAY;
  }

  return Math.min(2, Math.max(1, Math.trunc(value)));
}

export function mailboxSyncIntervalMs(perDay: number): number {
  return Math.round(DAY_MS / normalizedFrequencyPerDay(perDay));
}

export function retryDelayMs(failureCode: string): number {
  return LONG_RETRY_CODES.has(failureCode) ? LONG_RETRY_MS : SHORT_RETRY_MS;
}

export type MailboxSyncSchedule = {
  readonly due: boolean;
  readonly running: boolean;
  /** Only set when a future check is known. */
  readonly nextScheduledAt: Date | null;
};

/**
 * Derives the next due point from the persisted state and the current global
 * frequency. A live lease means a run is already executing. A future
 * `nextAttemptAt` is the failure backoff and wins over the normal interval.
 * The frequency is read fresh by the caller, so changing it changes the next
 * due point without touching stored cursors.
 */
export function computeMailboxSyncSchedule(
  state: MailboxAccountState | null,
  now: Date,
  perDay: number,
): MailboxSyncSchedule {
  if (state === null) {
    return { due: true, running: false, nextScheduledAt: null };
  }

  if (state.leaseUntil !== null && state.leaseUntil.getTime() > now.getTime()) {
    return { due: false, running: true, nextScheduledAt: null };
  }

  // A RUNNING row without a live lease is an execution that stopped without
  // finalising (for example a process restart). Resume it immediately rather
  // than waiting for the next normal interval; the cursor makes it safe.
  if (state.status === 'RUNNING') {
    return { due: true, running: false, nextScheduledAt: null };
  }

  if (
    state.nextAttemptAt !== null &&
    state.nextAttemptAt.getTime() > now.getTime()
  ) {
    return {
      due: false,
      running: false,
      nextScheduledAt: state.nextAttemptAt,
    };
  }

  if (state.lastSuccessAt === null) {
    return { due: true, running: false, nextScheduledAt: null };
  }

  const next = new Date(
    state.lastSuccessAt.getTime() + mailboxSyncIntervalMs(perDay),
  );
  const due = next.getTime() <= now.getTime();

  return {
    due,
    running: false,
    nextScheduledAt: due ? null : next,
  };
}

export function isMailboxSyncDue(
  state: MailboxAccountState | null,
  now: Date,
  perDay: number,
): boolean {
  return computeMailboxSyncSchedule(state, now, perDay).due;
}
