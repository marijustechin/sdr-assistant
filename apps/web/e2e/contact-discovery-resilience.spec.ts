import { expect, test } from '@playwright/test';

const API_URL = 'http://127.0.0.1:4200';

test.beforeEach(async ({ request }) => {
  await request.post(`${API_URL}/__reset`);
});

test('shows provider waiting state while preserving previous results', async ({
  page,
}) => {
  await page.goto('/researches/job-stage05-waiting');
  await page.getByRole('tab', { name: /Contacts/ }).click();

  await expect(
    page.getByText('Stage 05 Contact Discovery is running…'),
  ).toBeVisible();
  await expect(page.getByText('40 of 63 companies processed.')).toBeVisible();
  await expect(
    page.getByText(
      /Waiting for Firecrawl rate limit reset\. Retrying automatically in \d+ seconds\./,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(/Firecrawl: 120 requests, 5 rate-limit responses/),
  ).toBeVisible();
  await expect(page.locator('.stage05-company')).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: 'Run Contact Discovery again' }),
  ).toBeDisabled();
});

test('shows the incomplete state and resumes to a published completion', async ({
  page,
}) => {
  await page.goto('/researches/job-stage05-incomplete');
  await page.getByRole('tab', { name: /Contacts/ }).click();

  await expect(page.getByText('Contact Discovery incomplete')).toBeVisible();
  await expect(
    page.getByText(
      '40 companies processed successfully. 23 companies could not be processed due to technical errors.',
    ),
  ).toBeVisible();
  await expect(
    page.getByText('Technical failures are not commercial exclusions.'),
  ).toBeVisible();
  await expect(
    page.getByText('Previous published results remain available.'),
  ).toBeVisible();
  await expect(page.locator('.stage05-company')).toHaveCount(1);

  await page.getByRole('button', { name: 'Resume processing' }).click();

  await expect(
    page.getByText('Stage 05 Contact Discovery is running…'),
  ).toBeVisible();
  await expect(page.getByText('Published contact discovery')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('.stage05-company')).toHaveCount(2);
  await expect(page.getByRole('tab', { name: /Contacts/ })).toContainText('2');
});
