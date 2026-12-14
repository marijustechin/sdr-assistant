// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { fetchResearchRecipientQueue, fetchFirstContactSuppressions } =
  vi.hoisted(() => ({
    fetchResearchRecipientQueue: vi.fn(),
    fetchFirstContactSuppressions: vi.fn(),
  }));

vi.mock('@/entities/research/client', () => ({
  fetchResearchRecipientQueue,
  fetchFirstContactSuppressions,
}));

vi.mock('../api/suppress-company-action', () => ({
  suppressCompanyAction: vi.fn(),
}));

vi.mock('../api/unsuppress-company-action', () => ({
  unsuppressCompanyAction: vi.fn(),
}));

import type {
  FirstContactSuppression,
  RecipientCheck,
  RecipientQueue,
  RecipientQueueItem,
} from '@/entities/research/client';

import type { RecipientQueueData } from '../model/recipient-queue';
import { unsuppressCompanyAction } from '../api/unsuppress-company-action';
import { ResearchCommunication } from './research-communication';

function item(overrides: Partial<RecipientQueueItem> = {}): RecipientQueueItem {
  const primaryEmail = overrides.primaryEmail ?? 'sales@alpha-sauna.test';

  return {
    id: 'recipient-1',
    companyName: 'Alpha Sauna OÜ',
    domain: 'alpha-sauna.test',
    primaryEmail,
    effectiveEmail: primaryEmail,
    effectiveEmailSource: 'PREPARED',
    alternativeEmails: ['info@alpha-sauna.test'],
    selectionReason: 'SALES_DEPARTMENT',
    status: 'PREPARED',
    skipReason: null,
    lastAttemptAt: null,
    createdAt: '2026-11-27T10:00:00.000Z',
    updatedAt: '2026-11-27T10:00:00.000Z',
    ...overrides,
  };
}

function queue(overrides: Partial<RecipientQueue> = {}): RecipientQueue {
  return {
    publication: {
      runId: 'run-1',
      publishedAt: '2026-11-27T10:00:00.000Z',
    },
    prepared: true,
    frozen: false,
    newerPublication: null,
    totals: {
      retainedCompanies: 71,
      preparedRecipients: 2,
      alternativeContacts: 1,
    },
    items: [
      item(),
      item({
        id: 'recipient-2',
        companyName: 'Beta',
        domain: 'beta.test',
        primaryEmail: 'hello@beta.test',
        alternativeEmails: [],
        selectionReason: 'GENERAL_MAILBOX',
      }),
    ],
    page: 1,
    pageSize: 25,
    totalItems: 2,
    ...overrides,
  };
}

function readyQueue(
  overrides: Partial<RecipientQueue> = {},
): RecipientQueueData {
  return { state: 'ready', queue: queue(overrides) };
}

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

function renderCommunication(
  initial: RecipientQueueData,
  suppressions: readonly FirstContactSuppression[] = [],
  check: RecipientCheck | null = null,
): void {
  fetchFirstContactSuppressions.mockResolvedValue({
    ok: true,
    data: suppressions,
  });
  render(
    <ResearchCommunication
      researchId="research-1"
      initial={initial}
      suppressions={suppressions}
      recipientCheck={check}
      recipientCheckError={null}
    />,
  );
}

function metricValues(): string[] {
  return Array.from(document.querySelectorAll('.contact-totals dd')).map(
    (element) => element.textContent ?? '',
  );
}

afterEach(() => {
  cleanup();
  fetchResearchRecipientQueue.mockReset();
  fetchFirstContactSuppressions.mockReset();
});

describe('ResearchCommunication', () => {
  it('distinguishes the prepared address from a policy-selected effective address', () => {
    renderCommunication(
      readyQueue({
        items: [
          item({
            primaryEmail: 'contact@info.com',
            effectiveEmail: 'info@termo-mediena.test',
            effectiveEmailSource: 'PROFILE_OWNED_ALTERNATIVE',
          }),
        ],
      }),
    );

    expect(screen.getByText('Prepared address')).toBeTruthy();
    expect(screen.getByText('contact@info.com')).toBeTruthy();
    expect(screen.getByText('Effective delivery address')).toBeTruthy();
    expect(screen.getByText('info@termo-mediena.test')).toBeTruthy();
    expect(
      screen.getByText(
        /Profile-owned alternative\. Used for SMTP and delivery history when policy v2 is active\./,
      ),
    ).toBeTruthy();
  });

  it('shows a missing effective address without hiding the prepared address', () => {
    renderCommunication(
      readyQueue({
        items: [
          item({
            primaryEmail: 'contact@info.com',
            effectiveEmail: null,
            effectiveEmailSource: null,
          }),
        ],
      }),
    );

    expect(screen.getByText('contact@info.com')).toBeTruthy();
    expect(
      screen.getByText(
        'No verified delivery address is available for this recipient.',
      ),
    ).toBeTruthy();
  });

  it('renders the prepared queue from the server page without a write or read', () => {
    renderCommunication(readyQueue());

    expect(fetchResearchRecipientQueue).not.toHaveBeenCalled();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Recipient queue' }),
    ).toBeTruthy();
    expect(metricValues()).toEqual(['71', '2', '1']);
    expect(screen.getByText('Alpha Sauna OÜ')).toBeTruthy();
    expect(screen.getByText('alpha-sauna.test')).toBeTruthy();
    expect(screen.getByText('sales@alpha-sauna.test')).toBeTruthy();
    expect(screen.getAllByText('Prepared', { exact: true })).toHaveLength(2);
    expect(screen.getByText('Sales / commercial mailbox')).toBeTruthy();
    expect(screen.getByText('1 alternative contact')).toBeTruthy();
    expect(screen.getByText('info@alpha-sauna.test')).toBeTruthy();
    expect(screen.getByText(/not yet eligible or authorized/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /send/i })).toBeNull();
    expect(document.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it('shows the per-recipient check result and skip reason', () => {
    renderCommunication(readyQueue(), [], {
      id: 'check-1',
      status: 'COMPLETED',
      startedAt: '2026-12-14T09:00:00.000Z',
      completedAt: '2026-12-14T09:01:00.000Z',
      lastProgressAt: '2026-12-14T09:01:00.000Z',
      processedCount: 2,
      totalCount: 2,
      stale: false,
      lastCheckedAt: '2026-12-14T09:01:00.000Z',
      failureCode: null,
      summary: {
        prepared: 2,
        checked: 2,
        previouslyContacted: 1,
        otherExcluded: 0,
        eligible: 1,
        notChecked: 0,
      },
      items: [
        {
          recipientId: 'recipient-1',
          category: 'ELIGIBLE',
          decision: 'NO_EVIDENCE',
          skipReason: null,
        },
        {
          recipientId: 'recipient-2',
          category: 'PREVIOUSLY_CONTACTED',
          decision: 'SAME_SUBJECT',
          skipReason: 'PREVIOUSLY_CONTACTED',
        },
      ],
    });

    expect(
      screen.getByText('Recipient check: Eligible — no previous contact found'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Recipient check: Previously contacted for this product — previously contacted about the same product or a sufficiently similar subject',
      ),
    ).toBeTruthy();
  });

  it('searches through the same-origin read and updates the visible page', async () => {
    fetchResearchRecipientQueue.mockResolvedValue({
      ok: true,
      data: queue({
        items: [
          item({
            id: 'recipient-beta',
            companyName: 'Beta Wood',
            domain: 'beta.test',
            primaryEmail: 'hello@beta.test',
            alternativeEmails: [],
            selectionReason: 'GENERAL_MAILBOX',
          }),
        ],
        totalItems: 1,
      }),
    });
    renderCommunication(readyQueue());

    fireEvent.change(screen.getByLabelText('Search recipients'), {
      target: { value: 'beta' },
    });

    await waitFor(() =>
      expect(fetchResearchRecipientQueue).toHaveBeenCalledWith(
        'research-1',
        { q: 'beta', page: 1, pageSize: 25 },
        expect.anything(),
      ),
    );
    await waitFor(() => expect(screen.getByText('Beta Wood')).toBeTruthy());
    expect(screen.getByText('Showing 1–1 of 1 company')).toBeTruthy();
    expect(screen.queryByText('Alpha Sauna OÜ')).toBeNull();
  });

  it('paginates from server totals and never truncates silently', async () => {
    const firstPageItems = Array.from({ length: 25 }, (_value, index) =>
      item({
        id: `recipient-${index}`,
        companyName: `Company ${index}`,
        domain: `company-${index}.test`,
        primaryEmail: `info@company-${index}.test`,
        alternativeEmails: [],
        selectionReason: 'GENERAL_MAILBOX',
      }),
    );

    renderCommunication(
      readyQueue({
        items: firstPageItems,
        totals: {
          retainedCompanies: 30,
          preparedRecipients: 30,
          alternativeContacts: 0,
        },
        totalItems: 30,
        page: 1,
        pageSize: 25,
      }),
    );

    expect(screen.getByText('Showing 1–25 of 30 companies')).toBeTruthy();
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Previous page' }),
    ).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Next page' })).toHaveProperty(
      'disabled',
      false,
    );

    const lastPageItems = Array.from({ length: 5 }, (_value, index) =>
      item({
        id: `recipient-last-${index}`,
        companyName: `Company ${25 + index}`,
        domain: `company-${25 + index}.test`,
        primaryEmail: `info@company-${25 + index}.test`,
        alternativeEmails: [],
        selectionReason: 'GENERAL_MAILBOX',
      }),
    );

    fetchResearchRecipientQueue.mockResolvedValue({
      ok: true,
      data: queue({
        items: lastPageItems,
        totals: {
          retainedCompanies: 30,
          preparedRecipients: 30,
          alternativeContacts: 0,
        },
        totalItems: 30,
        page: 2,
        pageSize: 25,
      }),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));

    await waitFor(() =>
      expect(fetchResearchRecipientQueue).toHaveBeenCalledWith(
        'research-1',
        { q: '', page: 2, pageSize: 25 },
        expect.anything(),
      ),
    );
    await waitFor(() =>
      expect(screen.getByText('Showing 26–30 of 30 companies')).toBeTruthy(),
    );
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next page' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('shows the missing-publication state', () => {
    renderCommunication(
      readyQueue({
        publication: null,
        prepared: false,
        totals: {
          retainedCompanies: 0,
          preparedRecipients: 0,
          alternativeContacts: 0,
        },
        items: [],
        totalItems: 0,
      }),
    );

    expect(
      screen.getByText(/No published Stage 05 Contact Discovery result/),
    ).toBeTruthy();
    expect(screen.queryByText('Total companies')).toBeNull();
  });

  it('shows the empty prepared-queue state', () => {
    renderCommunication(
      readyQueue({
        totals: {
          retainedCompanies: 0,
          preparedRecipients: 0,
          alternativeContacts: 0,
        },
        items: [],
        totalItems: 0,
      }),
    );

    expect(metricValues()).toEqual(['0', '0', '0']);
    expect(
      screen.getByText(
        'The published result has no retained companies with usable email addresses.',
      ),
    ).toBeTruthy();
  });

  it('shows an empty search result without changing the global totals', async () => {
    fetchResearchRecipientQueue.mockResolvedValue({
      ok: true,
      data: queue({
        items: [],
        totalItems: 0,
        totals: {
          retainedCompanies: 71,
          preparedRecipients: 71,
          alternativeContacts: 63,
        },
      }),
    });
    renderCommunication(readyQueue());

    fireEvent.change(screen.getByLabelText('Search recipients'), {
      target: { value: 'nothing' },
    });

    await waitFor(() =>
      expect(screen.getByText('No recipients match this search.')).toBeTruthy(),
    );
    expect(metricValues()).toEqual(['71', '71', '63']);
  });

  it('hides the alternatives section when a recipient has none', () => {
    renderCommunication(readyQueue());

    const beta = screen.getByText('Beta').closest('li');
    expect(beta).not.toBeNull();
    expect(
      within(beta as HTMLElement).queryByText('0 alternative contacts'),
    ).toBeNull();
    expect(
      within(beta as HTMLElement).queryByText(
        'No alternative email addresses recorded.',
      ),
    ).toBeNull();

    const alpha = screen.getByText('Alpha Sauna OÜ').closest('li');
    expect(alpha).not.toBeNull();
    expect(
      within(alpha as HTMLElement).getByText('1 alternative contact'),
    ).toBeTruthy();
  });

  it('shows a persisted domain suppression and unsuppresses only that entry', async () => {
    vi.mocked(unsuppressCompanyAction).mockResolvedValue({ ok: true });
    const domain = suppression();
    renderCommunication(readyQueue(), [domain]);

    const row = screen.getByText('Alpha Sauna OÜ').closest('li');
    expect(row).not.toBeNull();
    const alpha = within(row as HTMLElement);

    expect(alpha.getByText('Suppressed')).toBeTruthy();
    expect(alpha.getByRole('button', { name: 'Unsuppress' })).toBeTruthy();
    expect(
      alpha.queryByRole('button', { name: 'Suppress company domain' }),
    ).toBeNull();

    fireEvent.click(alpha.getByRole('button', { name: 'Unsuppress' }));

    await waitFor(() =>
      expect(within(row as HTMLElement).queryByText('Suppressed')).toBeNull(),
    );
    expect(
      within(row as HTMLElement).getByRole('button', {
        name: 'Suppress company domain',
      }),
    ).toBeTruthy();
  });

  it('keeps an independent email suppression after removing the domain entry', async () => {
    vi.mocked(unsuppressCompanyAction).mockResolvedValue({ ok: true });
    const domain = suppression();
    const email = suppression({
      id: 'email-1',
      scope: 'EMAIL',
      value: 'sales@alpha-sauna.test',
      reason: 'OPT_OUT',
    });
    renderCommunication(readyQueue(), [domain, email]);

    const row = screen.getByText('Alpha Sauna OÜ').closest('li');
    expect(row).not.toBeNull();
    const alpha = within(row as HTMLElement);

    fireEvent.click(alpha.getByRole('button', { name: 'Unsuppress' }));

    await waitFor(() => expect(alpha.getByText('Suppressed')).toBeTruthy());
    expect(alpha.queryByRole('button', { name: 'Unsuppress' })).toBeNull();
    expect(alpha.getByText(/Suppressed independently/)).toBeTruthy();
  });

  it('renders an initial load error and retries through the read endpoint', async () => {
    fetchResearchRecipientQueue.mockResolvedValue({
      ok: true,
      data: queue(),
    });
    renderCommunication({ state: 'error', message: 'The API is unavailable.' });

    expect(screen.getByText('The API is unavailable.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() =>
      expect(fetchResearchRecipientQueue).toHaveBeenCalledWith(
        'research-1',
        { q: '', page: 1, pageSize: 25 },
        expect.anything(),
      ),
    );
    await waitFor(() =>
      expect(screen.getByText('Alpha Sauna OÜ')).toBeTruthy(),
    );
  });

  it('keeps the loaded page and offers a retry when a read fails', async () => {
    fetchResearchRecipientQueue.mockResolvedValue({
      ok: false,
      status: 500,
      reason: 'http',
      message: 'The API is unavailable.',
    });
    renderCommunication(readyQueue());

    fireEvent.change(screen.getByLabelText('Search recipients'), {
      target: { value: 'beta' },
    });

    await waitFor(() =>
      expect(screen.getByText('The API is unavailable.')).toBeTruthy(),
    );
    expect(screen.getByText('Alpha Sauna OÜ')).toBeTruthy();

    fetchResearchRecipientQueue.mockResolvedValue({
      ok: true,
      data: queue({ items: [], totalItems: 0 }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() =>
      expect(fetchResearchRecipientQueue).toHaveBeenCalledTimes(2),
    );
  });
});
