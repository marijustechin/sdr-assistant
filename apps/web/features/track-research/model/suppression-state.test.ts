import { describe, expect, it } from 'vitest';

import type { FirstContactSuppression } from '@/entities/research/client';

import { recipientSuppressionState } from './suppression-state';

function suppression(
  overrides: Partial<FirstContactSuppression> = {},
): FirstContactSuppression {
  return {
    id: 'suppression-1',
    scope: 'DOMAIN',
    value: 'alpha-sauna.test',
    reason: 'MANUAL',
    note: null,
    sourceMessageId: null,
    createdAt: '2026-11-29T15:14:53.515Z',
    ...overrides,
  };
}

const recipient = {
  domain: 'alpha-sauna.test',
  primaryEmail: 'sales@alpha-sauna.test',
};

describe('recipient suppression state', () => {
  it('is unsuppressed when no entry matches', () => {
    expect(recipientSuppressionState([], recipient)).toEqual({
      suppressed: false,
      domainSuppression: null,
      emailSuppression: null,
      removableDomainSuppression: null,
    });
  });

  it('marks a manual domain entry as suppressed and removable', () => {
    const state = recipientSuppressionState(
      [suppression({ value: 'Alpha-Sauna.Test' })],
      recipient,
    );

    expect(state.suppressed).toBe(true);
    expect(state.removableDomainSuppression?.id).toBe('suppression-1');
  });

  it('keeps an email opt-out independent and not removable here', () => {
    const state = recipientSuppressionState(
      [
        suppression({
          id: 'opt-out',
          scope: 'EMAIL',
          value: 'Sales@Alpha-Sauna.Test',
          reason: 'OPT_OUT',
        }),
      ],
      recipient,
    );

    expect(state.suppressed).toBe(true);
    expect(state.emailSuppression?.id).toBe('opt-out');
    expect(state.removableDomainSuppression).toBeNull();
  });

  it('remains suppressed by an email entry after the domain entry is removed', () => {
    const domain = suppression();
    const email = suppression({
      id: 'email-entry',
      scope: 'EMAIL',
      value: 'sales@alpha-sauna.test',
      reason: 'OPT_OUT',
    });
    const remaining = [domain, email].filter((entry) => entry.id !== domain.id);

    expect(
      recipientSuppressionState([domain, email], recipient).suppressed,
    ).toBe(true);
    expect(recipientSuppressionState(remaining, recipient).suppressed).toBe(
      true,
    );
    expect(
      recipientSuppressionState(remaining, recipient)
        .removableDomainSuppression,
    ).toBeNull();
  });

  it('does not treat a non-manual domain entry as removable', () => {
    const state = recipientSuppressionState(
      [suppression({ reason: 'HARD_BOUNCE' })],
      recipient,
    );

    expect(state.suppressed).toBe(true);
    expect(state.removableDomainSuppression).toBeNull();
  });
});
