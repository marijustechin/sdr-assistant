// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MailboxSyncStatus } from '@/entities/email-account/client';
import { toast } from '@/shared/lib/toast';

import { EmailAccountMailboxSync } from './mailbox-sync-status';

const { fetchMailboxSyncStatusClient, checkMailNowAction } = vi.hoisted(() => ({
  fetchMailboxSyncStatusClient: vi.fn(),
  checkMailNowAction: vi.fn(),
}));

vi.mock('@/entities/email-account/client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/entities/email-account/client')>();

  return { ...actual, fetchMailboxSyncStatusClient };
});

vi.mock('../api/action', () => ({ checkMailNowAction }));

vi.mock('@/shared/lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function status(overrides: Partial<MailboxSyncStatus> = {}): MailboxSyncStatus {
  return {
    accountId: 'account-1',
    enabled: true,
    status: 'IDLE',
    running: false,
    lastSuccessAt: '2026-11-28T10:00:00.000Z',
    lastAttemptAt: '2026-11-28T10:00:00.000Z',
    nextScheduledAt: '2026-11-28T22:00:00.000Z',
    due: false,
    lastRunImported: 3,
    totals: { total: 108, inbound: 21, outbound: 87 },
    folders: [
      {
        role: 'INBOX',
        importedCount: 21,
        lastUid: '22',
        uidNext: '23',
        initialSyncCompleted: true,
      },
    ],
    failureCode: null,
    ...overrides,
  };
}

function renderStatus(
  initial: MailboxSyncStatus,
  enabled = initial.enabled,
): void {
  render(
    <EmailAccountMailboxSync
      accountId={initial.accountId}
      enabled={enabled}
      initial={initial}
    />,
  );
}

describe('EmailAccountMailboxSync', () => {
  it('renders compact counts, last success and the manual action', () => {
    renderStatus(status());

    expect(screen.getByText('Synced')).toBeTruthy();
    expect(
      screen.getByText('108 messages · 21 received · 87 sent'),
    ).toBeTruthy();
    expect(screen.getByText('New in last check: 3')).toBeTruthy();
    expect(screen.getByText(/Last successful check:/)).toBeTruthy();
    expect(screen.getByText(/Next check:/)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Check mail now' }),
    ).not.toBeNull();
  });

  it('disables the action for a disabled account', () => {
    renderStatus(status({ enabled: false }), false);

    expect(screen.getByText('Sync paused')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Check mail now' }),
    ).toHaveProperty('disabled', true);
  });

  it('shows progress and disables the action while running', async () => {
    fetchMailboxSyncStatusClient.mockResolvedValue({
      ok: true,
      data: status({ status: 'RUNNING', running: true, lastRunImported: 4 }),
    });
    renderStatus(
      status({ status: 'RUNNING', running: true, lastRunImported: 4 }),
    );

    expect(screen.getAllByText('Checking…').length).toBeGreaterThan(0);
    expect(screen.getByText('Importing… 4 messages so far')).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Checking…' });
    expect(button).toHaveProperty('disabled', true);

    await waitFor(() => {
      expect(fetchMailboxSyncStatusClient).toHaveBeenCalledWith('account-1');
    });
  });

  it('shows the safe failure text', () => {
    renderStatus(
      status({ status: 'FAILED', failureCode: 'AUTHENTICATION_FAILED' }),
    );

    expect(screen.getByText('Needs attention')).toBeTruthy();
    expect(
      screen.getByText(
        'The server rejected the saved mailbox username or password.',
      ),
    ).toBeTruthy();
  });

  it('starts a manual check and refreshes the status', async () => {
    checkMailNowAction.mockResolvedValue({
      ok: true,
      startedAt: '2026-11-28T12:00:00.000Z',
    });
    fetchMailboxSyncStatusClient.mockResolvedValue({
      ok: true,
      data: status({ lastRunImported: 12 }),
    });
    renderStatus(
      status({
        status: 'NOT_SYNCED',
        lastSuccessAt: null,
        lastAttemptAt: null,
        nextScheduledAt: null,
        due: true,
        lastRunImported: 0,
        totals: { total: 0, inbound: 0, outbound: 0 },
        folders: [],
        failureCode: null,
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Check mail now' }));

    await waitFor(() => {
      expect(checkMailNowAction).toHaveBeenCalledWith('account-1');
      expect(toast.success).toHaveBeenCalled();
      expect(fetchMailboxSyncStatusClient).toHaveBeenCalledWith('account-1');
    });
  });
});
