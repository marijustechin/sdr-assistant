import { expect, test } from '@playwright/test';

const API_URL = 'http://127.0.0.1:4100';

test.beforeEach(async ({ request }) => {
  await request.post(`${API_URL}/__reset`);
});

test('adds, lists and removes an email suppression', async ({
  page,
  request,
}) => {
  await page.goto('/settings');

  await expect(
    page.getByRole('heading', { name: 'Communication suppression' }),
  ).toBeVisible();
  await expect(page.getByText('No suppressions yet.')).toBeVisible();

  await page.getByLabel('Email address').fill('Owner@Example.test');
  await page.getByRole('button', { name: 'Add suppression' }).click();

  await expect(page.getByText('Suppression added')).toBeVisible();
  await expect(page.getByText('owner@example.test')).toBeVisible();
  await expect(page.getByText(/Email address · Manual/)).toBeVisible();

  await page.reload();
  await expect(page.getByText('owner@example.test')).toBeVisible();

  await request.get(`${API_URL}/health`);
  await page
    .getByRole('button', {
      name: 'Remove suppression owner@example.test',
    })
    .click();

  await expect(page.getByText('Suppression removed')).toBeVisible();
  await expect(page.getByText('No suppressions yet.')).toBeVisible();
});

test('rejects a public mailbox domain and accepts a company domain', async ({
  page,
}) => {
  await page.goto('/settings');

  await page.locator('#suppression-scope').selectOption('DOMAIN');

  const value = page.locator('#suppression-value');

  await value.fill('gmail.com');
  await page.getByRole('button', { name: 'Add suppression' }).click();

  await expect(page.getByText(/public mailbox provider domain/)).toBeVisible();

  await value.fill('alpha-sauna.test');
  await page.getByRole('button', { name: 'Add suppression' }).click();

  await expect(page.getByText('Suppression added')).toBeVisible();
  await expect(page.getByText('alpha-sauna.test')).toBeVisible();
  await expect(page.getByText(/Company domain · Manual/)).toBeVisible();
});

test('shows a safe API validation error', async ({ page }) => {
  await page.goto('/settings');

  await page.getByLabel('Email address').fill('not-an-address');
  await page.getByRole('button', { name: 'Add suppression' }).click();

  await expect(page.getByText(/valid email address/i)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Add suppression' }),
  ).toBeEnabled();
});
