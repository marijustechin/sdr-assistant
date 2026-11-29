import { describe, expect, it } from 'vitest';

import {
  computeMailboxSyncSchedule,
  isMailboxSyncDue,
  MAILBOX_SYNC_FREQUENCY_KEY,
  mailboxSyncIntervalMs,
  normalizedFrequencyPerDay,
  retryDelayMs,
} from '../src/modules/mailbox-sync/mailbox-sync.schedule.js';
import { SETTINGS_BY_KEY } from '../src/modules/settings/settings.registry.js';
import type { MailboxAccountState } from '../src/modules/mailbox-sync/mailbox-sync.types.js';

const NOW = new Date('2026-11-28T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;

function state(
  overrides: Partial<MailboxAccountState> = {},
): MailboxAccountState {
  return {
    emailAccountId: 'account-1',
    imapFingerprint: 'fingerprint',
    status: 'IDLE',
    inboxFolderPath: null,
    sentFolderPath: null,
    inboxFolderFound: true,
    sentFolderFound: true,
    lastAttemptAt: null,
    lastSuccessAt: null,
    nextAttemptAt: null,
    failureCode: null,
    lastRunImported: 0,
    leaseToken: null,
    leaseUntil: null,
    ...overrides,
  };
}

function ago(hours: number): Date {
  return new Date(NOW.getTime() - hours * HOUR);
}

describe('mailbox synchronization schedule', () => {
  it('registers the once/twice-daily setting with a twice-daily default', () => {
    expect(SETTINGS_BY_KEY.get(MAILBOX_SYNC_FREQUENCY_KEY)).toMatchObject({
      type: 'integer',
      defaultValue: 2,
      min: 1,
      max: 2,
    });
  });

  it('treats an account without state as due', () => {
    expect(computeMailboxSyncSchedule(null, NOW, 2)).toEqual({
      due: true,
      running: false,
      nextScheduledAt: null,
    });
  });

  it('applies a once- or twice-daily interval from the last success', () => {
    expect(
      computeMailboxSyncSchedule(
        state({ lastSuccessAt: ago(11) }),
        NOW,
        2,
      ),
    ).toEqual({
      due: false,
      running: false,
      nextScheduledAt: new Date(ago(11).getTime() + 12 * HOUR),
    });

    expect(
      isMailboxSyncDue(state({ lastSuccessAt: ago(13) }), NOW, 2),
    ).toBe(true);
    expect(
      isMailboxSyncDue(state({ lastSuccessAt: ago(13) }), NOW, 1),
    ).toBe(false);
    expect(
      isMailboxSyncDue(state({ lastSuccessAt: ago(25) }), NOW, 1),
    ).toBe(true);
  });

  it('treats an active lease as running and never due', () => {
    const running = computeMailboxSyncSchedule(
      state({
        lastSuccessAt: ago(20),
        leaseToken: 'token',
        leaseUntil: new Date(NOW.getTime() + 2 * HOUR),
      }),
      NOW,
      2,
    );

    expect(running).toEqual({
      due: false,
      running: true,
      nextScheduledAt: null,
    });
  });

  it('recovers an expired lease by making the account due again', () => {
    const schedule = computeMailboxSyncSchedule(
      state({
        lastSuccessAt: ago(20),
        leaseToken: 'token',
        leaseUntil: new Date(NOW.getTime() - 1),
      }),
      NOW,
      2,
    );

    expect(schedule.running).toBe(false);
    expect(schedule.due).toBe(true);
  });

  it('resumes an interrupted RUNNING row immediately even inside the interval', () => {
    const schedule = computeMailboxSyncSchedule(
      state({
        status: 'RUNNING',
        lastSuccessAt: ago(1),
        leaseToken: 'dead-token',
        leaseUntil: new Date(NOW.getTime() - 1),
      }),
      NOW,
      2,
    );

    expect(schedule).toEqual({
      due: true,
      running: false,
      nextScheduledAt: null,
    });
  });

  it('honours the future failure backoff before the normal interval', () => {
    const nextAttemptAt = new Date(NOW.getTime() + 6 * HOUR);
    const schedule = computeMailboxSyncSchedule(
      state({
        lastSuccessAt: ago(20),
        status: 'FAILED',
        failureCode: 'AUTHENTICATION_FAILED',
        nextAttemptAt,
      }),
      NOW,
      2,
    );

    expect(schedule).toEqual({
      due: false,
      running: false,
      nextScheduledAt: nextAttemptAt,
    });

    expect(
      isMailboxSyncDue(
        state({
          lastSuccessAt: ago(20),
          nextAttemptAt: new Date(NOW.getTime() - 1),
        }),
        NOW,
        2,
      ),
    ).toBe(true);
  });

  it('normalizes frequency and computes the interval', () => {
    expect(normalizedFrequencyPerDay(0)).toBe(1);
    expect(normalizedFrequencyPerDay(1)).toBe(1);
    expect(normalizedFrequencyPerDay(2)).toBe(2);
    expect(normalizedFrequencyPerDay(9)).toBe(2);
    expect(normalizedFrequencyPerDay(Number.NaN)).toBe(2);
    expect(mailboxSyncIntervalMs(1)).toBe(24 * HOUR);
    expect(mailboxSyncIntervalMs(2)).toBe(12 * HOUR);
  });

  it('backs off long for credential, TLS and configuration failures', () => {
    for (const code of [
      'AUTHENTICATION_FAILED',
      'TLS_FAILURE',
      'INVALID_CONFIGURATION',
      'UNSAFE_DESTINATION',
      'CREDENTIAL_UNAVAILABLE',
      'CONFIGURATION_CHANGED',
      'ACCOUNT_DISABLED',
      'INBOX_NOT_FOUND',
    ]) {
      expect(retryDelayMs(code)).toBe(6 * HOUR);
    }

    for (const code of [
      'CONNECTION_TIMEOUT',
      'CONNECTION_REFUSED',
      'CONNECTION_FAILED',
      'MAILBOX_SYNC_FAILED',
      'CURSOR_CONFLICT',
    ]) {
      expect(retryDelayMs(code)).toBe(15 * 60 * 1000);
    }
  });
});
