import { expect, test, type APIRequestContext } from '@playwright/test';

const API_URL = 'http://127.0.0.1:4100';

const ACCOUNT = {
  name: 'Outreach mailbox',
  senderName: 'Sales Team',
  emailAddress: 'sales@example.test',
  enabled: true,
  smtpHost: 'smtp.example.test',
  smtpPort: 587,
  smtpSecurity: 'STARTTLS',
  smtpUsername: 'smtp-user',
  smtpPassword: 'synthetic-smtp-secret',
  imapHost: 'imap.example.test',
  imapPort: 993,
  imapSecurity: 'TLS',
  imapUsername: 'imap-user',
  imapPassword: 'synthetic-imap-secret',
};

test.beforeEach(async ({ request }) => {
  await request.post(`${API_URL}/__reset`);
});

async function seedAccount(
  request: APIRequestContext,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const response = await request.post(`${API_URL}/email-accounts`, {
    data: { ...ACCOUNT, ...overrides },
  });

  expect(response.ok()).toBe(true);

  const payload: unknown = await response.json();
  const id =
    typeof payload === 'object' && payload !== null && 'id' in payload
      ? String(payload.id)
      : '';

  expect(id).not.toBe('');

  return id;
}

async function seedSyncState(
  request: APIRequestContext,
  accountId: string,
  state: Record<string, unknown>,
): Promise<void> {
  const response = await request.post(`${API_URL}/__mailbox-sync`, {
    data: { accountId, ...state },
  });

  expect(response.ok()).toBe(true);
}

test('shows the default status and completes a manual check', async ({
  page,
  request,
}) => {
  await seedAccount(request);
  await page.goto('/settings/email-accounts');

  await expect(page.getByText('Never checked')).toBeVisible();
  await expect(page.getByText('Check mail now')).toBeEnabled();

  await page.getByRole('button', { name: 'Check mail now' }).click();

  const notifications = page.getByRole('region', { name: 'Notifications' });
  await expect(notifications.getByText('Mailbox check started')).toBeVisible();
  await expect(page.getByText('12 messages · 3 received · 9 sent')).toBeVisible(
    {
      timeout: 15_000,
    },
  );
  await expect(page.getByText('New in last check: 12')).toBeVisible();
  await expect(page.getByText('Check mail now')).toBeEnabled();
});

test('renders last success, totals, new count and next check', async ({
  page,
  request,
}) => {
  const accountId = await seedAccount(request);
  await seedSyncState(request, accountId, {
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
      {
        role: 'SENT',
        importedCount: 87,
        lastUid: '89',
        uidNext: '90',
        initialSyncCompleted: true,
      },
    ],
  });

  await page.goto('/settings/email-accounts');

  await expect(page.getByText('Synced')).toBeVisible();
  await expect(
    page.getByText('108 messages · 21 received · 87 sent'),
  ).toBeVisible();
  await expect(page.getByText('New in last check: 3')).toBeVisible();
  await expect(page.getByText('Last successful check:')).toBeVisible();
  await expect(page.getByText('Next check:')).toBeVisible();
  await expect(page.getByText('Check mail now')).toBeEnabled();
});

test('disables the action for a disabled account', async ({
  page,
  request,
}) => {
  const accountId = await seedAccount(request, { enabled: false });
  await seedSyncState(request, accountId, {
    status: 'IDLE',
    running: false,
    lastSuccessAt: '2026-11-28T10:00:00.000Z',
    due: false,
    nextScheduledAt: '2026-11-28T22:00:00.000Z',
    totals: { total: 4, inbound: 1, outbound: 3 },
  });

  await page.goto('/settings/email-accounts');

  await expect(page.getByText('Disabled').first()).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Check mail now' }),
  ).toBeDisabled();
});

test('renders a safe failure and its next retry', async ({ page, request }) => {
  const accountId = await seedAccount(request);
  await seedSyncState(request, accountId, {
    status: 'FAILED',
    running: false,
    failureCode: 'AUTHENTICATION_FAILED',
    lastSuccessAt: '2026-11-28T08:00:00.000Z',
    nextScheduledAt: '2026-11-28T20:00:00.000Z',
    due: false,
    lastRunImported: 0,
    totals: { total: 108, inbound: 21, outbound: 87 },
  });

  await page.goto('/settings/email-accounts');

  await expect(page.getByText('Needs attention')).toBeVisible();
  await expect(
    page.getByText(
      'The server rejected the saved mailbox username or password.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Check mail now' }),
  ).toBeEnabled();
});

test('shows progress and disables the action while running', async ({
  page,
  request,
}) => {
  const accountId = await seedAccount(request);
  await seedSyncState(request, accountId, {
    status: 'RUNNING',
    running: true,
    advance: false,
    lastRunImported: 4,
    lastSuccessAt: '2026-11-28T08:00:00.000Z',
    totals: { total: 100, inbound: 20, outbound: 80 },
  });

  await page.goto('/settings/email-accounts');

  await expect(page.getByText('Checking…').first()).toBeVisible();
  await expect(page.getByText('Importing… 4 messages so far')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Checking…' })).toBeDisabled();
});

test('saves the global frequency and exposes it from Settings', async ({
  page,
}) => {
  await page.goto('/settings');
  await expect(
    page.getByRole('heading', { name: 'Mailbox synchronization' }),
  ).toBeVisible();

  await page.goto('/settings/mailbox');

  await expect(
    page.getByRole('heading', { name: 'Mailbox sync settings' }),
  ).toBeVisible();
  const input = page.getByLabel('Checks per day');
  await expect(input).toHaveValue('2');

  await input.fill('1');
  await page.getByRole('button', { name: 'Save settings' }).click();

  const notifications = page.getByRole('region', { name: 'Notifications' });
  await expect(notifications.getByText('Settings saved')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Checks per day')).toHaveValue('1');
});
