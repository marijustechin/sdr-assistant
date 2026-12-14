import { describe, expect, it } from 'vitest';

import {
  comparePriorProducts,
  eligibilityFromSemanticAssessment,
} from '../src/modules/first-contact/first-contact.eligibility.js';
import type { SemanticAssessmentView } from '../src/modules/first-contact/first-contact.types.js';

function assessment(
  overrides: Partial<SemanticAssessmentView> = {},
): SemanticAssessmentView {
  return {
    decision: 'SAME_SUBJECT',
    optOut: false,
    optOutCheckComplete: true,
    optOutMessageIds: [],
    evidenceMessageIds: [],
    historyComplete: true,
    invalidCode: null,
    ...overrides,
  };
}

describe('product-aware repeat contact', () => {
  it('classifies known prior products conservatively', () => {
    expect(comparePriorProducts([], 'product-a')).toBe('UNKNOWN');
    expect(comparePriorProducts(['product-a'], 'product-a')).toBe('SAME');
    expect(comparePriorProducts(['product-b'], 'product-a')).toBe('DIFFERENT');
    expect(
      comparePriorProducts(['product-b', 'product-a'], 'product-a'),
    ).toBe('SAME');
  });

  it('blocks same company + same product regardless of subject similarity', () => {
    expect(
      eligibilityFromSemanticAssessment(
        assessment({ decision: 'DIFFERENT_SUBJECT' }),
        'SAME',
      ),
    ).toEqual({
      status: 'SKIPPED',
      decision: 'SAME_PRODUCT',
      skipReason: 'PREVIOUSLY_CONTACTED',
    });
  });

  it('allows same company + different product even when the subject looks similar', () => {
    expect(
      eligibilityFromSemanticAssessment(
        assessment({ decision: 'SAME_SUBJECT' }),
        'DIFFERENT',
      ),
    ).toEqual({
      status: 'ELIGIBLE',
      decision: 'DIFFERENT_PRODUCT',
      skipReason: null,
    });
  });

  it('keeps opt-out and unverifiable-history precedence', () => {
    expect(
      eligibilityFromSemanticAssessment(
        assessment({ optOut: true }),
        'DIFFERENT',
      ),
    ).toEqual({
      status: 'SKIPPED',
      decision: 'SUPPRESSED',
      skipReason: 'OPTED_OUT',
    });

    expect(
      eligibilityFromSemanticAssessment(
        assessment({ optOutCheckComplete: false }),
        'DIFFERENT',
      ),
    ).toEqual({
      status: 'SKIPPED',
      decision: 'INVALID',
      skipReason: 'PREVIOUS_CONTACT_UNVERIFIABLE',
    });
  });

  it('keeps the existing semantic fallback when product identity is unknown', () => {
    expect(
      eligibilityFromSemanticAssessment(
        assessment({ decision: 'SAME_SUBJECT' }),
        'UNKNOWN',
      ),
    ).toEqual({
      status: 'SKIPPED',
      decision: 'SAME_SUBJECT',
      skipReason: 'PREVIOUSLY_CONTACTED',
    });

    expect(
      eligibilityFromSemanticAssessment(
        assessment({ decision: 'DIFFERENT_SUBJECT' }),
        'UNKNOWN',
      ),
    ).toEqual({
      status: 'ELIGIBLE',
      decision: 'DIFFERENT_SUBJECT',
      skipReason: null,
    });
  });
});
