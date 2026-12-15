import { expect, test } from '@playwright/test';

const API_URL = 'http://127.0.0.1:4200';

test.beforeEach(async ({ request }) => {
  await request.post(`${API_URL}/__reset`);
});

/**
 * The accepted Contacts tab must render a published Contact Discovery V3 run
 * without a new screen. Unconfirmed V3 addresses are stored but are never
 * usable, so the UI must not show them as contact values.
 */
test('renders Contact Discovery V3 results and hides unconfirmed addresses', async ({
  page,
}) => {
  await page.goto('/researches/job-stage05-v3');
  await page.getByRole('tab', { name: /Contacts/ }).click();

  await expect(page.getByRole('heading', { name: 'Contacts' })).toBeVisible();
  await expect(page.locator('.stage05-company')).toHaveCount(1);

  const alpha = page
    .locator('.stage05-company')
    .filter({ hasText: 'V3 Alpha SIA' });
  await expect(alpha).toBeVisible();
  await expect(alpha.getByText('info@v3-alpha.test')).toBeVisible();
  await expect(alpha.getByText('unconfirmed@v3-alpha.test')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /Contacts/ })).toContainText('1');
});

test('confirms, cancels, shows progress and refreshes results after a rerun', async ({
  page,
}) => {
  await page.goto('/researches/job-stage05-v3');
  await page.getByRole('tab', { name: /Contacts/ }).click();

  const runAgain = page.getByRole('button', {
    name: 'Run Contact Discovery again',
  });
  await expect(runAgain).toBeEnabled();
  await expect(page.locator('.stage05-company')).toHaveCount(1);

  await runAgain.click();
  const dialog = page.getByRole('dialog', {
    name: 'Run Contact Discovery again?',
  });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(
    'All 2 research candidates will be processed again.',
  );
  await expect(dialog).toContainText('This may incur additional API costs.');
  await expect(dialog).toContainText(
    'Existing results will remain available until the new run completes successfully.',
  );

  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.stage05-company')).toHaveCount(1);

  await runAgain.click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Run again' })
    .click();

  await expect(
    page.getByText('Stage 05 Contact Discovery is running…'),
  ).toBeVisible();
  await expect(page.getByText(/\d+ of 2 companies processed\./)).toBeVisible();
  await expect(page.locator('progress')).toBeVisible();
  await expect(
    page.getByText(
      'Previous published results remain available until the new run completes.',
    ),
  ).toBeVisible();
  await expect(page.locator('.stage05-company')).toHaveCount(1);

  await expect(page.getByText('Published contact discovery')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('.stage05-company')).toHaveCount(2);
  await expect(page.getByText('V3 Beta SIA')).toBeVisible();
  await expect(page.getByRole('tab', { name: /Contacts/ })).toContainText('2');
});
