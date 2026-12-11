import { describe, expect, it } from 'vitest';

import {
  validateQueueAgainstRun,
  validatedUsableEmails,
} from '../../src/modules/first-contact/communication-validation.js';

const SOURCE = {
  origin: 'firecrawl',
  method: 'page',
  sourceUrl: 'https://alpha.example/kontakti',
  quote: 'Rakstiet mums: info@alpha.example',
};

const VALID_METADATA = {
  contactDiscovery: {
    domain: 'alpha.example',
    companyName: 'Alpha Example',
    validation: { contractVersion: 4 },
    emails: [
      {
        value: 'info@alpha.example',
        ownership: 'usable',
        confirmed: true,
        suitable: true,
        sources: [SOURCE],
      },
      {
        value: 'sales@alpha.example',
        ownership: 'usable',
        confirmed: true,
        suitable: true,
        sources: [SOURCE],
      },
      {
        value: 'uncertain@alpha.example',
        ownership: 'uncertain',
        confirmed: false,
        suitable: true,
        sources: [SOURCE],
      },
      {
        value: 'unreviewed@alpha.example',
        ownership: 'usable',
        confirmed: false,
        suitable: true,
        sources: [SOURCE],
      },
      {
        value: 'abuse@alpha.example',
        ownership: 'usable',
        confirmed: true,
        suitable: false,
        sources: [SOURCE],
      },
      {
        value: 'ungrounded@alpha.example',
        ownership: 'usable',
        confirmed: true,
        suitable: true,
        sources: [],
      },
    ],
  },
};

function validate(overrides: {
  runVersion?: string | null;
  latestPublishedRunId?: string | null;
  queueSourceRunId?: string | null;
  primaryEmail?: string;
  alternativeEmails?: string[];
  metadata?: unknown;
  owner?: { domains: readonly string[]; names: readonly string[] };
}) {
  return validateQueueAgainstRun({
    runVersion:
      overrides.runVersion === undefined
        ? 'contact-discovery-v3.1'
        : overrides.runVersion,
    latestPublishedRunId:
      overrides.latestPublishedRunId === undefined
        ? 'run-1'
        : overrides.latestPublishedRunId,
    queueSourceRunId:
      overrides.queueSourceRunId === undefined
        ? 'run-1'
        : overrides.queueSourceRunId,
    ...(overrides.owner === undefined ? {} : { owner: overrides.owner }),
    recipients: [
      {
        sourceResultId: 'result-1',
        primaryEmail: overrides.primaryEmail ?? 'info@alpha.example',
        alternativeEmails: overrides.alternativeEmails ?? [
          'sales@alpha.example',
        ],
      },
    ],
    results: [
      {
        id: 'result-1',
        decision: 'ACCEPTED',
        metadata: overrides.metadata ?? VALID_METADATA,
      },
    ],
  });
}

describe('SDR-018 queue validation', () => {
  it('accepts a prepared queue whose confirmed contacts match the validated results', () => {
    expect(validate({})).toEqual({ validated: true, reason: null });
  });

  it('blocks a queue that belongs to an older publication', () => {
    expect(validate({ latestPublishedRunId: 'run-2' })).toEqual({
      validated: false,
      reason: 'QUEUE_STALE',
    });
  });

  it('blocks the historical versions, including the pre-correction V3 pilot', () => {
    expect(validate({ runVersion: 'contact-discovery-v3' })).toEqual({
      validated: false,
      reason: 'QUEUE_SOURCE_UNVALIDATED',
    });
    expect(validate({ runVersion: 'contact-discovery-v2.1' })).toEqual({
      validated: false,
      reason: 'QUEUE_SOURCE_UNVALIDATED',
    });
    expect(validate({ runVersion: 'contact-discovery-v2' })).toEqual({
      validated: false,
      reason: 'QUEUE_SOURCE_UNVALIDATED',
    });
  });

  it('blocks a result without the V4 validation contract', () => {
    expect(
      validate({ metadata: { contactDiscovery: { emails: [] } } }),
    ).toEqual({
      validated: false,
      reason: 'QUEUE_RECIPIENT_UNVALIDATED',
    });
  });

  it('blocks the pre-correction V3 contract even with a V3 run version', () => {
    expect(
      validate({
        metadata: {
          contactDiscovery: {
            validation: { contractVersion: 3 },
            emails: [
              {
                value: 'info@alpha.example',
                ownership: 'usable',
                confirmed: true,
                suitable: true,
                sources: [SOURCE],
              },
            ],
          },
        },
      }),
    ).toEqual({
      validated: false,
      reason: 'QUEUE_RECIPIENT_UNVALIDATED',
    });
  });

  it('blocks an unconfirmed primary even when it is the only contact', () => {
    expect(validate({ primaryEmail: 'unreviewed@alpha.example' })).toEqual({
      validated: false,
      reason: 'QUEUE_RECIPIENT_UNVALIDATED',
    });
  });

  it('blocks unconfirmed, unsuitable or ungrounded alternatives', () => {
    expect(
      validate({ alternativeEmails: ['unreviewed@alpha.example'] }),
    ).toEqual({
      validated: false,
      reason: 'QUEUE_RECIPIENT_UNVALIDATED',
    });
    expect(validate({ alternativeEmails: ['abuse@alpha.example'] })).toEqual({
      validated: false,
      reason: 'QUEUE_RECIPIENT_UNVALIDATED',
    });
    expect(
      validate({ alternativeEmails: ['ungrounded@alpha.example'] }),
    ).toEqual({
      validated: false,
      reason: 'QUEUE_RECIPIENT_UNVALIDATED',
    });
  });

  it('blocks a queue row that becomes the sender own company after an account change', () => {
    expect(
      validate({
        owner: { domains: ['alpha.example'], names: [] },
      }),
    ).toEqual({
      validated: false,
      reason: 'QUEUE_RECIPIENT_OWN_COMPANY',
    });
  });

  it('exposes only confirmed, grounded, suitable addresses as usable', () => {
    expect([...validatedUsableEmails(VALID_METADATA)]).toEqual([
      'info@alpha.example',
      'sales@alpha.example',
    ]);
  });
});
