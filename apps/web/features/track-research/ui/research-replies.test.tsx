// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { CommunicationReplies } from '@/entities/research/client';

import { ResearchReplies } from './research-replies';

afterEach(cleanup);

function replies(
  overrides: Partial<CommunicationReplies> = {},
): CommunicationReplies {
  return {
    summary: {
      total: 2,
      repliedCompanies: 2,
      interested: 1,
      questions: 1,
      negative: 0,
      autoReplies: 0,
      optOuts: 1,
      other: 0,
      pending: 0,
      failed: 0,
    },
    items: [
      {
        id: 'reply-1',
        category: 'INTERESTED',
        summary: 'The company asked for a price list.',
        optOut: false,
        status: 'ASSESSED',
        failureCode: null,
        companyName: 'Alpha Sauna',
        companyDomain: 'alpha-sauna.test',
        fromAddress: 'sales@alpha-sauna.test',
        subject: 'Re: Thermowood cladding',
        receivedAt: '2026-12-12T09:00:00.000Z',
      },
      {
        id: 'reply-2',
        category: 'OPT_OUT',
        summary: 'The recipient asked not to receive further emails.',
        optOut: true,
        status: 'ASSESSED',
        failureCode: null,
        companyName: 'Beta Timber',
        companyDomain: 'beta-timber.test',
        fromAddress: 'info@beta-timber.test',
        subject: 'Re: Thermowood cladding',
        receivedAt: '2026-12-12T10:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

describe('ResearchReplies', () => {
  it('renders reply interpretations', () => {
    render(<ResearchReplies replies={replies()} />);

    expect(screen.getByText('Alpha Sauna')).toBeTruthy();
    expect(
      screen.getByText('The company asked for a price list.'),
    ).toBeTruthy();
    expect(screen.getByText('Opt-out registered')).toBeTruthy();
  });

  it('renders the empty state without a separate action', () => {
    render(
      <ResearchReplies
        replies={replies({
          summary: {
            total: 0,
            repliedCompanies: 0,
            interested: 0,
            questions: 0,
            negative: 0,
            autoReplies: 0,
            optOuts: 0,
            other: 0,
            pending: 0,
            failed: 0,
          },
          items: [],
        })}
      />,
    );

    expect(
      screen.getByText(
        'No replies linked yet. New replies are processed automatically after the mailbox is synchronized.',
      ),
    ).toBeTruthy();
  });

  it('shows a retryable interpretation failure without hiding the reply', () => {
    render(
      <ResearchReplies
        replies={replies({
          items: [
            {
              id: 'reply-3',
              category: null,
              summary: null,
              optOut: false,
              status: 'FAILED',
              failureCode: 'PROVIDER_ERROR',
              companyName: 'Gamma Wood',
              companyDomain: 'gamma-wood.test',
              fromAddress: 'info@gamma-wood.test',
              subject: 'Re: Thermowood cladding',
              receivedAt: null,
            },
          ],
        })}
      />,
    );

    expect(screen.getByText('Interpretation failed')).toBeTruthy();
    expect(screen.getByText(/PROVIDER_ERROR/)).toBeTruthy();
  });
});
