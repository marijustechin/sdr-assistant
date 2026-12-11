import { expect, test } from '@playwright/test';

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
