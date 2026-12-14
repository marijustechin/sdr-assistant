// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { fetchMailboxSyncStatusClient, checkResearchMailboxAction } = vi.hoisted(
  () => ({
    fetchMailboxSyncStatusClient: vi.fn(),
    checkResearchMailboxAction: vi.fn(),
  }),
);

vi.mock('@/entities/email-account/client', () => ({
  fetchMailboxSyncStatusClient,
  describeMailboxSyncFailure: (code: string) => `failure:${code}`,
}));

vi.mock('../api/check-research-mailbox-action', () => ({
  checkResearchMailboxAction,
}));

import type {
  CommunicationReplies,
  FirstContactCounts,
  RecipientCheck,
} from '@/entities/research/client';

import { CommunicationOverview } from './communication-overview';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const counts: FirstContactCounts = {
  PREPARED: 20,
  ELIGIBLE: 5,
  SENDING: 0,
  SENT: 18,
  SKIPPED: 6,
  FAILED: 2,
  UNCERTAIN: 1,
};

const replies: CommunicationReplies = {
  summary: {
    total: 2,
    repliedCompanies: 2,
    interested: 1,
    questions: 1,
    negative: 0,
    autoReplies: 0,
    optOuts: 0,
    other: 0,
    pending: 0,
    failed: 0,
  },
  items: [],
};

const account = {
  id: 'account-1',
  emailAddress: 'sales@example.test',
  enabled: true,
};

function recipientCheck(
  overrides: Partial<RecipientCheck> = {},
): RecipientCheck {
  return {
    id: 'check-1',
    status: 'COMPLETED',
    startedAt: '2026-12-14T09:00:00.000Z',
    completedAt: '2026-12-14T09:01:00.000Z',
    lastProgressAt: '2026-12-14T09:01:00.000Z',
    processedCount: 52,
    totalCount: 52,
    stale: false,
    lastCheckedAt: '2026-12-14T09:01:00.000Z',
    failureCode: null,
    summary: {
      prepared: 52,
      checked: 52,
      previouslyContacted: 5,
      otherExcluded: 2,
      eligible: 45,
      notChecked: 0,
    },
    items: [],
    ...overrides,
  };
}

function metricValues(): string[] {
  return Array.from(
    document.querySelectorAll('.communication-overview dd'),
  ).map((element) => element.textContent ?? '');
}

describe('CommunicationOverview', () => {
  it('renders result-first counts and the mailbox check action', async () => {
    fetchMailboxSyncStatusClient.mockResolvedValue({
      ok: true,
      data: {
        accountId: 'account-1',
        enabled: true,
        status: 'IDLE',
        running: false,
        lastSuccessAt: '2026-12-14T09:00:00.000Z',
        lastAttemptAt: '2026-12-14T09:00:00.000Z',
        nextScheduledAt: null,
        due: false,
        lastRunImported: 0,
        totals: { total: 0, inbound: 0, outbound: 0 },
        folders: [],
        failureCode: null,
      },
    });

    render(
      <CommunicationOverview
        counts={counts}
        replies={replies}
        account={account}
        onMailboxChecked={vi.fn()}
        recipientCheck={recipientCheck()}
        recipientCheckError={null}
        checkingRecipients={false}
        onCheckRecipients={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('heading', { name: 'Communication overview' }),
    ).toBeTruthy();
    expect(screen.getByText('Prepared recipients')).toBeTruthy();
    expect(screen.getByText('Sent emails')).toBeTruthy();
    expect(
      screen.getByText('Previously contacted for this product'),
    ).toBeTruthy();
    expect(screen.getByText('Other excluded recipients')).toBeTruthy();
    expect(screen.getByText('Eligible recipients')).toBeTruthy();
    expect(metricValues()).toEqual(['52', '5', '2', '45', '18', '2', '1']);
    expect(screen.getByText('Replied companies')).toBeTruthy();
    expect(screen.getByText('Interested companies')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Check recipients' }),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole('button', {
          name: 'Check mailbox now',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);

    await waitFor(() => {
      expect(screen.getByText(/Last successful check:/)).toBeTruthy();
    });
  });

  it('explains when no email account is assigned', () => {
    render(
      <CommunicationOverview
        counts={counts}
        replies={replies}
        account={null}
        onMailboxChecked={vi.fn()}
        recipientCheck={null}
        recipientCheckError={null}
        checkingRecipients={false}
        onCheckRecipients={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/No email account is assigned to this research/),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole('button', {
          name: 'Check mailbox now',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('does not present eligibility as established before the first check', () => {
    render(
      <CommunicationOverview
        counts={counts}
        replies={replies}
        account={account}
        onMailboxChecked={vi.fn()}
        recipientCheck={null}
        recipientCheckError={null}
        checkingRecipients={false}
        onCheckRecipients={vi.fn()}
      />,
    );

    expect(metricValues()).toEqual(['52', '—', '—', '—', '18', '2', '1']);
    expect(
      screen.getByText(/Recipients have not been checked yet/),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole('button', {
          name: 'Check recipients',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it('shows progress while checking recipients', () => {
    render(
      <CommunicationOverview
        counts={counts}
        replies={replies}
        account={account}
        onMailboxChecked={vi.fn()}
        recipientCheck={recipientCheck({
          status: 'RUNNING',
          completedAt: null,
          lastCheckedAt: null,
          processedCount: 10,
          summary: null,
        })}
        recipientCheckError={null}
        checkingRecipients
        onCheckRecipients={vi.fn()}
      />,
    );

    expect(metricValues()).toEqual(['52', '—', '—', '—', '18', '2', '1']);
    expect(screen.getByText(/Checking recipients… 10\/52/)).toBeTruthy();
    expect(
      (
        screen.getByRole('button', {
          name: 'Checking recipients…',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('warns when the previous check is stale', () => {
    render(
      <CommunicationOverview
        counts={counts}
        replies={replies}
        account={account}
        onMailboxChecked={vi.fn()}
        recipientCheck={recipientCheck({ stale: true })}
        recipientCheckError={null}
        checkingRecipients={false}
        onCheckRecipients={vi.fn()}
      />,
    );

    expect(metricValues()).toEqual(['52', '—', '—', '—', '18', '2', '1']);
    expect(screen.getByText(/Data changed since the last check/)).toBeTruthy();
  });
});
