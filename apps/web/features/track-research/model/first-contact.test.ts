import { describe, expect, it } from 'vitest';

import type {
  FirstContactCounts,
  FirstContactExecution,
} from '@/entities/research/client';

import {
  blockingReasonLabel,
  estimatedCompletion,
  FIRST_CONTACT_INTERVAL_DEFAULT,
  parseStartFormInput,
  pendingRecipients,
  totalRecipients,
  validateScheduleInput,
} from './first-contact';

function counts(
  overrides: Partial<FirstContactCounts> = {},
): FirstContactCounts {
  return {
    PREPARED: 0,
    ELIGIBLE: 0,
    SENDING: 0,
    SENT: 0,
    SKIPPED: 0,
    FAILED: 0,
    UNCERTAIN: 0,
    ...overrides,
  };
}

function execution(
  overrides: Partial<FirstContactExecution> = {},
): FirstContactExecution {
  return {
    id: 'execution-1',
    status: 'RUNNING',
    startMode: 'NOW',
    scheduledAt: '2026-11-29T08:00:00.000Z',
    intervalMinutes: 5,
    policyVersion: 'first-contact-v1',
    coverageSnapshot: null,
    coverageAcknowledgedAt: '2026-11-29T08:00:00.000Z',
    inputFingerprint: null,
    preflightCompletedAt: '2026-11-29T08:00:00.000Z',
    historyRefreshedAt: '2026-11-29T08:00:00.000Z',
    startedAt: '2026-11-29T08:00:00.000Z',
    lastProgressAt: '2026-11-29T08:00:00.000Z',
    nextSendAt: '2026-11-29T08:05:00.000Z',
    stoppedAt: null,
    completedAt: null,
    failureCode: null,
    createdAt: '2026-11-29T08:00:00.000Z',
    updatedAt: '2026-11-29T08:00:00.000Z',
    ...overrides,
  };
}

describe('first-contact model', () => {
  it('counts pending and total recipients across every lifecycle status', () => {
    const value = counts({
      PREPARED: 1,
      ELIGIBLE: 2,
      SENDING: 1,
      SENT: 3,
      SKIPPED: 4,
      FAILED: 1,
      UNCERTAIN: 1,
    });

    expect(totalRecipients(value)).toBe(13);
    expect(pendingRecipients(value)).toBe(4);
  });

  it('estimates completion from the next email and the remaining interval', () => {
    const value = counts({ ELIGIBLE: 3, SENT: 2 });

    expect(estimatedCompletion(execution(), value)?.toISOString()).toBe(
      '2026-11-29T08:15:00.000Z',
    );
  });

  it('has no meaningful estimate when not running or nothing remains', () => {
    expect(
      estimatedCompletion(
        execution({ status: 'PAUSED' }),
        counts({ ELIGIBLE: 2 }),
      ),
    ).toBeNull();
    expect(
      estimatedCompletion(
        execution({ nextSendAt: null }),
        counts({ ELIGIBLE: 2 }),
      ),
    ).toBeNull();
    expect(estimatedCompletion(execution(), counts({ SENT: 2 }))).toBeNull();
  });

  it('validates a future Europe/Vilnius schedule and converts it to UTC', () => {
    const result = validateScheduleInput(
      '2026-11-29 09:30',
      new Date('2026-11-29T07:00:00.000Z'),
    );

    expect(result.ok).toBe(true);

    if (result.ok) {
      expect(result.date.toISOString()).toBe('2026-11-29T07:30:00.000Z');
    }

    expect(
      validateScheduleInput(
        '2026-11-29T09:30',
        new Date('2026-11-29T07:00:00.000Z'),
      ),
    ).toMatchObject({ ok: true });

    expect(
      validateScheduleInput(
        '2026-11-29 09:30',
        new Date('2026-11-29T08:00:00.000Z'),
      ),
    ).toMatchObject({ ok: false });

    expect(
      validateScheduleInput(
        '2026-11-29 9:30',
        new Date('2026-11-29T07:00:00.000Z'),
      ),
    ).toMatchObject({ ok: false });

    expect(
      validateScheduleInput('', new Date('2026-11-29T08:00:00.000Z')),
    ).toMatchObject({ ok: false });
  });

  it('validates the start form with the same rules as the API', () => {
    const now = new Date('2026-11-29T08:00:00.000Z');

    expect(
      parseStartFormInput({
        mode: 'NOW',
        intervalMinutes: String(FIRST_CONTACT_INTERVAL_DEFAULT),
        scheduledAt: '',
        acknowledgeCoverage: true,
        now,
      }),
    ).toMatchObject({
      ok: true,
      values: { mode: 'NOW', intervalMinutes: 5, scheduledAt: null },
    });

    const missingAcknowledgement = parseStartFormInput({
      mode: 'NOW',
      intervalMinutes: '5',
      scheduledAt: '',
      acknowledgeCoverage: false,
      now,
    });
    expect(missingAcknowledgement).toMatchObject({ ok: false });

    for (const intervalMinutes of ['0', '121', '2.5', '']) {
      expect(
        parseStartFormInput({
          mode: 'NOW',
          intervalMinutes,
          scheduledAt: '',
          acknowledgeCoverage: true,
          now,
        }),
      ).toMatchObject({ ok: false });
    }

    expect(
      parseStartFormInput({
        mode: 'SCHEDULED',
        intervalMinutes: '5',
        scheduledAt: '2026-11-29 12:30',
        acknowledgeCoverage: true,
        now,
      }),
    ).toMatchObject({
      ok: true,
      values: { scheduledAt: new Date('2026-11-29T10:30:00.000Z') },
    });
  });

  it('maps every known blocking reason and keeps unknown codes visible', () => {
    expect(blockingReasonLabel('POLICY_NOT_CONFIGURED')).toMatch(
      /sending policy/i,
    );
    expect(blockingReasonLabel('CONTACT_DISCOVERY_INCOMPLETE')).toMatch(
      /newer Contact Discovery run is incomplete/i,
    );
    expect(
      blockingReasonLabel('PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE'),
    ).toMatch(/unresolved technical failures/i);
    expect(blockingReasonLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW');
  });
});
