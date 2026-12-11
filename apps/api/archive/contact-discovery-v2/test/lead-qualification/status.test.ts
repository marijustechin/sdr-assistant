import { describe, expect, it } from 'vitest';

import { deriveQualificationStatus } from '../../src/modules/lead-qualification/lead-qualification.status.js';
import type { ResultRecord } from '../../src/modules/lead-qualification/lead-qualification.repository.js';

function result(overrides: {
  decision?: 'ACCEPTED' | 'EXCLUDED';
  reason?: string | null;
  technicalFailure?: boolean;
  emails?: Array<{
    value: string;
    ownership: string;
    attribution?: string;
    confidence?: string;
    suitable?: boolean;
  }>;
}): ResultRecord {
  return {
    decision: overrides.decision ?? 'ACCEPTED',
    primaryExclusionReason: overrides.reason ?? null,
    technicalFailure: overrides.technicalFailure ?? false,
    metadata: {
      contactDiscovery: {
        validation: { contractVersion: 2 },
        emails: overrides.emails ?? [],
      },
    },
  } as unknown as ResultRecord;
}

describe('SDR-017 three-axis status derivation', () => {
  it('separates commercial qualification from a missing contact', () => {
    expect(deriveQualificationStatus(result({}), true)).toEqual({
      commercialStatus: 'QUALIFIED',
      contactStatus: 'NO_VERIFIED_CONTACT',
      operationalStatus: 'COMPLETED',
      communicationReady: false,
      communicationBlockers: ['NO_USABLE_EMAIL'],
    });
  });

  it('reports a verified contact only for a usable HIGH address', () => {
    const status = deriveQualificationStatus(
      result({
        emails: [
          {
            value: 'info@alpha.example',
            ownership: 'usable',
            attribution: 'company',
            confidence: 'high',
            suitable: true,
          },
        ],
      }),
      true,
    );

    expect(status.contactStatus).toBe('VERIFIED_CONTACT');
    expect(status.communicationReady).toBe(true);
    expect(status.communicationBlockers).toEqual([]);
  });

  it('keeps commercial fit when contact discovery failed technically', () => {
    const status = deriveQualificationStatus(
      result({ technicalFailure: true }),
      true,
    );

    expect(status.commercialStatus).toBe('QUALIFIED');
    expect(status.contactStatus).toBe('NOT_EVALUATED');
    expect(status.operationalStatus).toBe('TECHNICAL_FAILURE');
    expect(status.communicationBlockers).toEqual([
      'CONTACT_DISCOVERY_FAILED',
    ]);
  });

  it('marks insufficient evidence as UNVERIFIED, not rejected', () => {
    const status = deriveQualificationStatus(
      result({ decision: 'EXCLUDED', reason: 'INSUFFICIENT_EVIDENCE' }),
      true,
    );

    expect(status.commercialStatus).toBe('UNVERIFIED');
    expect(status.contactStatus).toBe('NOT_EVALUATED');
    expect(status.operationalStatus).toBe('SKIPPED');
  });

  it('marks proven irrelevance as NOT_QUALIFIED', () => {
    const status = deriveQualificationStatus(
      result({ decision: 'EXCLUDED', reason: 'IRRELEVANT_BUSINESS' }),
      true,
    );

    expect(status.commercialStatus).toBe('NOT_QUALIFIED');
    expect(status.contactStatus).toBe('NOT_EVALUATED');
  });

  it('preserves the historical meaning of a legacy run', () => {
    const status = deriveQualificationStatus(
      result({ decision: 'EXCLUDED', reason: 'EMAIL_NOT_FOUND' }),
      false,
    );

    expect(status.commercialStatus).toBe('NOT_QUALIFIED');
    expect(status.contactStatus).toBe('NOT_EVALUATED');
  });
});
