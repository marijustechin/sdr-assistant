import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';

const API_URL = 'http://127.0.0.1:4200';

/**
 * Synthetic mailbox. Every value is invented test data; the mock API starts no
 * real connection and the suite sends no email.
 */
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

async function seedAccount(request: APIRequestContext): Promise<string> {
  const response = await request.post(`${API_URL}/email-accounts`, {
    data: ACCOUNT,
  });
  expect(response.ok()).toBe(true);

  const payload: unknown = await response.json();

  if (typeof payload !== 'object' || payload === null || !('id' in payload)) {
    throw new Error('The mock API did not create an email account.');
  }

  const id = String(payload.id);
  const verified = await request.post(
    `${API_URL}/email-accounts/${id}/test-smtp`,
  );
  expect(verified.ok()).toBe(true);

  return id;
}

async function prepareResearch(request: APIRequestContext): Promise<void> {
  const accountId = await seedAccount(request);

  const assignment = await request.patch(
    `${API_URL}/research/job-profiles/communication/email-account`,
    { data: { emailAccountId: accountId } },
  );
  expect(assignment.ok()).toBe(true);

  const email = await request.patch(
    `${API_URL}/research/job-profiles/communication/initial-email`,
    { data: { subject: 'Synthetic subject', body: 'Synthetic body' } },
  );
  expect(email.ok()).toBe(true);
}

async function openCommunication(page: Page): Promise<void> {
  await page.goto('/researches/job-profiles');
  await page.getByRole('tab', { name: /Communication/ }).click();

  await expect(
    page.getByRole('heading', { level: 2, name: 'First contact' }),
  ).toBeVisible();
}

async function acknowledge(page: Page): Promise<void> {
  await page.getByRole('checkbox', { name: /I acknowledge/ }).check();
}

test('shows readiness, requires the coverage acknowledgement and starts now', async ({
  page,
  request,
}) => {
  await prepareResearch(request);
  await openCommunication(page);

  await expect(
    page.getByText('sales@example.test', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Verified', { exact: true })).toBeVisible();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect(
    page
      .locator('.first-contact-facts')
      .getByText('Recipients', { exact: true }),
  ).toBeVisible();

  const start = page.getByRole('button', { name: 'Start first contact' });
  await expect(start).toBeDisabled();

  await acknowledge(page);
  await expect(start).toBeEnabled();
  await start.click();

  await expect(page.getByText('First-contact execution started')).toBeVisible();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(page.getByText('Eligible recipients')).toBeVisible();
});

test('shows Contact Discovery blocking reasons and disables activation until they clear', async ({
  page,
  request,
}) => {
  await prepareResearch(request);
  await request.post(`${API_URL}/__first-contact`, {
    data: {
      researchId: 'job-profiles',
      readiness: {
        blockingReasons: [
          'CONTACT_DISCOVERY_ACTIVE',
          'CONTACT_DISCOVERY_INCOMPLETE',
          'PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE',
        ],
      },
    },
  });
  await openCommunication(page);

  await expect(
    page.getByText(
      'A newer Contact Discovery run is incomplete. Resume it or run Contact Discovery again before starting first contact.',
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Contact Discovery is running; wait for it to complete before starting first contact.',
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      'The current published Contact Discovery run contains unresolved technical failures. Run Contact Discovery again before starting first contact.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Start first contact' }),
  ).toBeDisabled();
  await expect(
    page.getByRole('checkbox', { name: /I acknowledge/ }),
  ).toBeDisabled();

  await request.post(`${API_URL}/__first-contact`, {
    data: { researchId: 'job-profiles', readiness: {} },
  });
  await page.reload();
  await page.getByRole('tab', { name: /Communication/ }).click();

  const start = page.getByRole('button', { name: 'Start first contact' });
  await expect(start).toBeDisabled();
  await acknowledge(page);
  await expect(start).toBeEnabled();
});

test('checks recipients, shows eligibility and never starts an execution', async ({
  page,
  request,
}) => {
  await prepareResearch(request);
  await openCommunication(page);

  const check = page.getByRole('button', { name: 'Check recipients' });
  await expect(check).toBeEnabled();
  await check.click();

  await expect(page.locator('.communication-overview dd')).toHaveText(
    ['3', '1', '1', '1', '0', '0', '0'],
    { timeout: 15_000 },
  );

  const rows = page.locator('.recipient-queue-row');
  await expect(
    rows
      .filter({ hasText: 'Alpha Sauna OÜ' })
      .getByText(/Recipient check: Eligible/),
  ).toBeVisible();
  await expect(
    rows
      .filter({ hasText: 'Beta' })
      .getByText(/Recipient check: Previously contacted for this product/),
  ).toBeVisible();
  await expect(
    rows
      .filter({ hasText: 'Gamma' })
      .getByText(/Recipient check: Other excluded/),
  ).toBeVisible();

  const state = await request.get(
    `${API_URL}/research/job-profiles/first-contact`,
  );
  expect(state.ok()).toBe(true);
  const payload: unknown = await state.json();
  expect(
    typeof payload === 'object' && payload !== null && 'execution' in payload
      ? payload.execution
      : 'missing',
  ).toBeNull();
});

test('shows linked reply counts and interpretations in Communication', async ({
  page,
  request,
}) => {
  await prepareResearch(request);
  await request.post(`${API_URL}/__first-contact`, {
    data: {
      researchId: 'job-profiles',
      replies: {
        summary: {
          total: 1,
          repliedCompanies: 1,
          interested: 1,
          questions: 0,
          negative: 0,
          autoReplies: 0,
          optOuts: 0,
          other: 0,
          pending: 0,
          failed: 0,
        },
        items: [
          {
            id: 'reply-e2e',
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
        ],
      },
    },
  });

  await openCommunication(page);

  await expect(
    page.getByRole('heading', { level: 2, name: 'Replies' }),
  ).toBeVisible();
  await expect(page.getByText('Replied companies')).toBeVisible();
  await expect(page.getByText('Alpha Sauna', { exact: true })).toBeVisible();
  await expect(
    page.getByText('The company asked for a price list.'),
  ).toBeVisible();
});

test('checks the assigned mailbox from Communication overview', async ({
  page,
  request,
}) => {
  await prepareResearch(request);
  await openCommunication(page);

  const button = page.getByRole('button', { name: 'Check mailbox now' });
  await expect(button).toBeEnabled();
  await button.click();

  await expect(page.getByText(/Last successful check:/)).toBeVisible({
    timeout: 20_000,
  });
});

test('validates the scheduled start and stores a UTC instant', async ({
  page,
  request,
}) => {
  await prepareResearch(request);
  await openCommunication(page);

  await page
    .getByRole('radio', { name: /Schedule for a specific date and time/ })
    .check();

  const scheduledAt = page.getByLabel('Start date and time (Europe/Vilnius)');

  await scheduledAt.fill('2020-01-01 10:00');
  await acknowledge(page);
  await page.getByRole('button', { name: 'Schedule first contact' }).click();

  await expect(
    page.getByText('The scheduled start must be in the future.'),
  ).toBeVisible();

  await scheduledAt.fill('2027-01-15 10:00');
  await page.getByRole('button', { name: 'Schedule first contact' }).click();

  await expect(page.getByText('Scheduled', { exact: true })).toBeVisible();
  await expect(page.getByText(/Starts 2027-01-15 10:00/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
});

test('pauses, resumes and cancels an execution while preserving the queue', async ({
  page,
  request,
}) => {
  await prepareResearch(request);
  await openCommunication(page);
  await acknowledge(page);
  await page.getByRole('button', { name: 'Start first contact' }).click();

  await expect(page.getByText('Running', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Cancel execution' }).click();
  await page.getByRole('button', { name: 'Confirm cancel' }).click();

  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
  await expect(
    page.getByText(/Historical recipient results remain available/),
  ).toBeVisible();
  await expect(page.locator('.recipient-queue-row')).toHaveCount(3);
});

test('presents progress, next email and recipient delivery states', async ({
  page,
  request,
}) => {
  await prepareResearch(request);

  await request.post(`${API_URL}/__first-contact`, {
    data: {
      researchId: 'job-profiles',
      execution: {
        status: 'RUNNING',
        startMode: 'NOW',
        scheduledAt: '2026-11-29T06:00:00.000Z',
        preflightCompletedAt: '2026-11-29T06:00:00.000Z',
        startedAt: '2026-11-29T06:00:00.000Z',
        nextSendAt: '2026-11-29T06:10:00.000Z',
        intervalMinutes: 5,
      },
      queueStatuses: [
        { id: 'recipient-alpha', status: 'SENT' },
        {
          id: 'recipient-beta',
          status: 'SKIPPED',
          skipReason: 'PREVIOUSLY_CONTACTED',
        },
        { id: 'recipient-gamma', status: 'ELIGIBLE' },
      ],
    },
  });

  await openCommunication(page);

  await expect(page.getByText('Running', { exact: true })).toBeVisible();
  await expect(page.locator('.communication-overview dd')).toHaveText([
    '3',
    '—',
    '—',
    '—',
    '1',
    '0',
    '0',
  ]);
  await expect(page.getByText(/Next email:/)).toBeVisible();
  await expect(page.getByText(/Estimated completion:/)).toBeVisible();

  const rows = page.locator('.recipient-queue-row');

  const alpha = rows.filter({ hasText: 'Alpha Sauna OÜ' });
  await expect(alpha.getByText('SMTP accepted', { exact: true })).toBeVisible();
  await expect(
    alpha.getByText(/confirmed delivery is not available/),
  ).toBeVisible();

  const beta = rows.filter({ hasText: 'Beta' });
  await expect(beta.getByText('Skipped', { exact: true })).toBeVisible();
  await expect(
    beta.getByText(
      /previously contacted about the same product or a sufficiently similar subject/,
    ),
  ).toBeVisible();
});

test('never presents an uncertain delivery as successful', async ({
  page,
  request,
}) => {
  await prepareResearch(request);

  await request.post(`${API_URL}/__first-contact`, {
    data: {
      researchId: 'job-profiles',
      execution: { status: 'RUNNING' },
      queueStatuses: [
        { id: 'recipient-alpha', status: 'UNCERTAIN' },
        { id: 'recipient-beta', status: 'PREPARED' },
        { id: 'recipient-gamma', status: 'PREPARED' },
      ],
    },
  });

  await openCommunication(page);

  const alpha = page
    .locator('.recipient-queue-row')
    .filter({ hasText: 'Alpha Sauna OÜ' });

  await expect(alpha.getByText('Delivery unknown')).toBeVisible();
  await expect(alpha.getByText('SMTP accepted')).toHaveCount(0);
  await expect(
    alpha.getByText(/may or may not have been delivered/),
  ).toBeVisible();
  await expect(page.locator('.communication-overview dd')).toHaveText([
    '3',
    '—',
    '—',
    '—',
    '0',
    '0',
    '0',
  ]);
});

test('locks composition while an execution is active and unlocks on cancel', async ({
  page,
  request,
}) => {
  await prepareResearch(request);

  await request.post(`${API_URL}/__first-contact`, {
    data: {
      researchId: 'job-profiles',
      execution: { status: 'PAUSED' },
    },
  });

  await page.goto('/researches/job-profiles');
  await page.getByRole('tab', { name: 'Settings' }).click();

  await expect(
    page.getByRole('heading', { name: 'Composition locked' }),
  ).toBeVisible();
  await expect(page.getByLabel('Subject')).toBeDisabled();
  await expect(page.getByLabel('Message')).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Save initial email' }),
  ).toBeDisabled();
  await expect(page.locator('#research-email-account')).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Remove assignment' }),
  ).toBeDisabled();
  await expect(page.getByLabel('Attachment file')).toBeDisabled();

  await page.getByRole('tab', { name: /Communication/ }).click();
  await page.getByRole('button', { name: 'Cancel execution' }).click();
  await page.getByRole('button', { name: 'Confirm cancel' }).click();
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Settings' }).click();

  await expect(
    page.getByRole('heading', { name: 'Composition locked' }),
  ).toHaveCount(0);
  await expect(page.getByLabel('Subject')).toBeEnabled();
});

test('keeps the frozen queue when a newer publication exists', async ({
  page,
  request,
}) => {
  await prepareResearch(request);

  await request.post(`${API_URL}/__first-contact`, {
    data: {
      researchId: 'job-profiles',
      execution: { status: 'PAUSED' },
      newerPublication: {
        runId: 'run-stage05-newer',
        publishedAt: '2026-11-29T07:00:00.000Z',
      },
    },
  });

  await openCommunication(page);

  await expect(
    page.getByText(/frozen to its prepared Stage 05 run/),
  ).toBeVisible();
  await expect(page.getByText(/newer publication/)).toBeVisible();
  await expect(page.locator('.recipient-queue-row')).toHaveCount(3);
});

test('shows the sending-policy blocker and refuses to start', async ({
  page,
  request,
}) => {
  await prepareResearch(request);

  await request.post(`${API_URL}/__first-contact`, {
    data: {
      researchId: 'job-profiles',
      readiness: { policyConfigured: false },
    },
  });

  await openCommunication(page);

  await expect(
    page.getByText(/No approved jurisdiction-specific sending policy/),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Start first contact' }),
  ).toBeDisabled();
});

test('suppresses a company domain from the Communication tab', async ({
  page,
  request,
}) => {
  await prepareResearch(request);
  await openCommunication(page);

  const alpha = page
    .locator('.recipient-queue-row')
    .filter({ hasText: 'Alpha Sauna OÜ' });

  await alpha.getByRole('button', { name: 'Suppress company domain' }).click();

  await expect(
    page.getByText('Domain alpha-sauna.test suppressed'),
  ).toBeVisible();

  await page.goto('/settings');

  await expect(
    page.getByRole('heading', { name: 'Communication suppression' }),
  ).toBeVisible();
  await expect(page.getByText('alpha-sauna.test')).toBeVisible();
});

test('shows a persisted domain suppression and unsuppresses it from the queue', async ({
  page,
  request,
}) => {
  await prepareResearch(request);

  await page.goto('/settings');
  await page.locator('#suppression-scope').selectOption('DOMAIN');
  await page.locator('#suppression-value').fill('alpha-sauna.test');
  await page.getByRole('button', { name: 'Add suppression' }).click();
  await expect(page.getByText('Suppression added')).toBeVisible();

  await openCommunication(page);

  const alpha = page
    .locator('.recipient-queue-row')
    .filter({ hasText: 'Alpha Sauna OÜ' });

  await expect(alpha.getByText('Prepared', { exact: true })).toBeVisible();
  await expect(alpha.getByText('Suppressed', { exact: true })).toBeVisible();
  await expect(alpha.getByRole('button', { name: 'Unsuppress' })).toBeVisible();
  await expect(
    alpha.getByRole('button', { name: 'Suppress company domain' }),
  ).toHaveCount(0);
  await expect(page.locator('.first-contact-facts dd').last()).toHaveText('1');

  await page.reload();
  await page.getByRole('tab', { name: /Communication/ }).click();

  await expect(alpha.getByText('Suppressed', { exact: true })).toBeVisible();
  await alpha.getByRole('button', { name: 'Unsuppress' }).click();

  await expect(
    page.getByText('Domain alpha-sauna.test unsuppressed'),
  ).toBeVisible();
  await expect(alpha.getByText('Prepared', { exact: true })).toBeVisible();
  await expect(alpha.getByText('Suppressed', { exact: true })).toHaveCount(0);
  await expect(
    alpha.getByRole('button', { name: 'Suppress company domain' }),
  ).toBeVisible();
  await expect(page.locator('.first-contact-facts dd').last()).toHaveText('0');

  await page.reload();
  await page.getByRole('tab', { name: /Communication/ }).click();

  await expect(
    alpha.getByRole('button', { name: 'Suppress company domain' }),
  ).toBeVisible();
  await expect(alpha.getByText('Suppressed', { exact: true })).toHaveCount(0);
});

test('keeps an independent email suppression after removing the domain entry', async ({
  page,
  request,
}) => {
  await prepareResearch(request);

  for (const entry of [
    { scope: 'DOMAIN', value: 'alpha-sauna.test' },
    { scope: 'EMAIL', value: 'sales@alpha-sauna.test' },
  ]) {
    const response = await request.post(
      `${API_URL}/communication-suppressions`,
      {
        data: entry,
      },
    );
    expect(response.ok()).toBe(true);
  }

  await openCommunication(page);

  const alpha = page
    .locator('.recipient-queue-row')
    .filter({ hasText: 'Alpha Sauna OÜ' });

  await expect(alpha.getByText('Prepared', { exact: true })).toBeVisible();
  await expect(alpha.getByText('Suppressed', { exact: true })).toBeVisible();
  await alpha.getByRole('button', { name: 'Unsuppress' }).click();

  await expect(
    page.getByText('Domain alpha-sauna.test unsuppressed'),
  ).toBeVisible();
  await expect(alpha.getByText('Prepared', { exact: true })).toBeVisible();
  await expect(alpha.getByText('Suppressed', { exact: true })).toBeVisible();
  await expect(alpha.getByRole('button', { name: 'Unsuppress' })).toHaveCount(
    0,
  );
  await expect(alpha.getByText(/Suppressed independently/)).toBeVisible();
});

test('lays out the first-contact controls compactly and hides empty alternatives', async ({
  page,
  request,
}) => {
  await prepareResearch(request);
  await openCommunication(page);

  const radio = page.getByRole('radio', { name: 'Start now' });
  const radioLabel = radio.locator('xpath=..');
  const radioBox = await radio.boundingBox();
  const radioLabelBox = await radioLabel.boundingBox();

  expect(radioBox).not.toBeNull();
  expect(radioLabelBox).not.toBeNull();
  if (radioBox === null || radioLabelBox === null) {
    throw new Error('The start-now control is not rendered.');
  }
  expect(radioBox.width).toBeLessThan(40);
  expect(radioLabelBox.height).toBeLessThan(32);
  expect(
    Math.abs(
      radioBox.y +
        radioBox.height / 2 -
        (radioLabelBox.y + radioLabelBox.height / 2),
    ),
  ).toBeLessThan(4);

  const checkbox = page.getByRole('checkbox');
  const checkboxLabel = checkbox.locator('xpath=..');
  const checkboxBox = await checkbox.boundingBox();
  const checkboxLabelBox = await checkboxLabel.boundingBox();

  expect(checkboxBox).not.toBeNull();
  expect(checkboxLabelBox).not.toBeNull();
  if (checkboxBox === null || checkboxLabelBox === null) {
    throw new Error('The coverage acknowledgement is not rendered.');
  }
  expect(checkboxBox.width).toBeLessThan(40);
  expect(Math.abs(checkboxBox.y - checkboxLabelBox.y)).toBeLessThan(8);

  const interval = page.locator('#first-contact-interval');
  expect((await interval.boundingBox())?.width).toBeLessThan(160);

  await page.getByRole('radio', { name: /Schedule/ }).check();
  expect(
    (await page.locator('#first-contact-scheduled-at').boundingBox())?.width,
  ).toBeLessThan(280);

  const alpha = page
    .locator('.recipient-queue-row')
    .filter({ hasText: 'Alpha Sauna OÜ' });
  const beta = page
    .locator('.recipient-queue-row')
    .filter({ hasText: 'beta-wood.test' });

  await expect(alpha.locator('details')).toHaveCount(1);
  await expect(alpha.getByText('1 alternative contact')).toBeVisible();
  await expect(beta.locator('details')).toHaveCount(0);
  await expect(beta.getByText(/alternative contact/i)).toHaveCount(0);

  const gap = await page
    .locator('.recipient-queue-list')
    .evaluate((element) => getComputedStyle(element).rowGap);
  expect(Number.parseFloat(gap)).toBeLessThan(8);
  const padding = await page
    .locator('.recipient-queue-row')
    .first()
    .evaluate((element) => getComputedStyle(element).paddingTop);
  expect(Number.parseFloat(padding)).toBeLessThanOrEqual(8);
});
