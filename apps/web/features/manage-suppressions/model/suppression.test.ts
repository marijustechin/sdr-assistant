import { describe, expect, it } from 'vitest';

import {
  parseSuppressionInput,
  SUPPRESSION_REASON_LABELS,
  SUPPRESSION_SCOPE_LABELS,
} from './suppression';

describe('suppression model', () => {
  it('labels the scopes and reasons', () => {
    expect(SUPPRESSION_SCOPE_LABELS).toEqual({
      EMAIL: 'Email address',
      DOMAIN: 'Company domain',
    });
    expect(SUPPRESSION_REASON_LABELS).toEqual({
      OPT_OUT: 'Detected opt-out',
      MANUAL: 'Manual',
      HARD_BOUNCE: 'Hard bounce',
    });
  });

  it('trims a valid address or domain and normalizes an empty note', () => {
    expect(
      parseSuppressionInput({
        scope: 'EMAIL',
        value: ' owner@example.test ',
        note: ' ',
      }),
    ).toMatchObject({
      ok: true,
      values: { value: 'owner@example.test', note: null },
    });

    expect(
      parseSuppressionInput({
        scope: 'DOMAIN',
        value: 'example.test',
        note: 'Known exception',
      }),
    ).toMatchObject({
      ok: true,
      values: { scope: 'DOMAIN', note: 'Known exception' },
    });
  });

  it('rejects a missing value, a bad scope and an over-long note', () => {
    expect(
      parseSuppressionInput({ scope: 'EMAIL', value: '  ', note: '' }),
    ).toMatchObject({ ok: false });

    expect(
      parseSuppressionInput({
        scope: 'PERSON',
        value: 'owner@example.test',
        note: '',
      }),
    ).toMatchObject({ ok: false });

    expect(
      parseSuppressionInput({
        scope: 'EMAIL',
        value: 'owner@example.test',
        note: 'x'.repeat(501),
      }),
    ).toMatchObject({ ok: false });
  });
});
