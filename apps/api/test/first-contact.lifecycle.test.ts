import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import {
  createHarness,
  fiveMinutes,
  runPreflight,
  seedLaunchable,
  startNow,
  TEST_NOW,
} from './first-contact.test-helpers.js';

describe('first-contact lifecycle', () => {
  it('starts now, runs the durable preflight and makes both recipients eligible', async () => {
    const harness = createHarness();
    seedLaunchable(harness);

    const started = await startNow(harness);

    expect(started.execution?.status).toBe('SCHEDULED');

    await harness.service.tick();

    const state = await harness.service.getState('research-1');

    expect(state.execution?.status).toBe('RUNNING');
    expect(state.execution?.preflightCompletedAt).not.toBeNull();
    expect(state.execution?.coverageAcknowledgedAt).not.toBeNull();
    expect(state.execution?.coverageSnapshot).not.toBeNull();
    expect(state.counts.ELIGIBLE).toBe(2);
    expect(state.counts.PREPARED).toBe(0);
    expect(harness.mailbox.syncs).toBe(1);
    expect(harness.history.rebuilds).toBe(1);
    expect(harness.history.contractLoads).toBe(1);
    expect(state.readiness.blockingReasons).toEqual(['EXECUTION_ACTIVE']);
  });

  it('blocks a queue whose source run is no longer the latest publication', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.store.researches.get('research-1')!.publishedRunId = 'run-2';

    await expect(startNow(harness)).rejects.toBeInstanceOf(ConflictException);
    expect(
      harness.store.executions.get('research-1') ?? null,
    ).toBeNull();
  });

  it('blocks a paused execution from resuming after a newer publication', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await startNow(harness);
    await harness.service.pause('research-1');

    harness.store.researches.get('research-1')!.publishedRunId = 'run-2';

    await expect(harness.service.resume('research-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('persists a scheduled start and waits for its instant, including after a restart', async () => {
    const harness = createHarness();
    seedLaunchable(harness);

    await harness.service.start({
      researchId: 'research-1',
      mode: 'SCHEDULED',
      scheduledAt: new Date('2026-11-29T09:30:00.000Z'),
      intervalMinutes: 10,
      acknowledgeCoverage: true,
    });

    await harness.service.tick();

    expect(harness.mailbox.syncs).toBe(0);
    expect((await harness.service.getState('research-1')).execution?.status).toBe(
      'SCHEDULED',
    );

    harness.clock.set('2026-11-29T09:30:00.000Z');
    await harness.service.tick();

    const state = await harness.service.getState('research-1');

    expect(state.execution?.status).toBe('RUNNING');
    expect(state.execution?.intervalMinutes).toBe(10);
    expect(state.execution?.startMode).toBe('SCHEDULED');
    expect(harness.mailbox.syncs).toBe(1);
  });

  it('rejects an invalid interval, a past schedule and a missing acknowledgement', async () => {
    const harness = createHarness();
    seedLaunchable(harness);

    await expect(
      harness.service.start({
        researchId: 'research-1',
        mode: 'NOW',
        scheduledAt: null,
        intervalMinutes: 0,
        acknowledgeCoverage: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      harness.service.start({
        researchId: 'research-1',
        mode: 'NOW',
        scheduledAt: null,
        intervalMinutes: 121,
        acknowledgeCoverage: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      harness.service.start({
        researchId: 'research-1',
        mode: 'SCHEDULED',
        scheduledAt: new Date('2026-11-28T09:30:00.000Z'),
        intervalMinutes: 5,
        acknowledgeCoverage: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      harness.service.start({
        researchId: 'research-1',
        mode: 'NOW',
        scheduledAt: null,
        intervalMinutes: 5,
        acknowledgeCoverage: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses to start when the account or the sending policy is not ready', async () => {
    const unverified = createHarness();
    seedLaunchable(unverified, {
      account: { smtpVerificationStatus: 'FAILED' },
    });

    await expect(startNow(unverified)).rejects.toBeInstanceOf(
      ConflictException,
    );

    const unconfiguredPolicy = createHarness();
    seedLaunchable(unconfiguredPolicy);
    unconfiguredPolicy.policy.configured = false;

    await expect(startNow(unconfiguredPolicy)).rejects.toBeInstanceOf(
      ConflictException,
    );

    const noQueue = createHarness();
    seedLaunchable(noQueue);
    noQueue.store.seedSettings('research-1', {
      emailAccountId: 'account-1',
      subject: 'Synthetic subject',
      body: 'Synthetic body',
      queueSourceRunId: 'run-missing',
    });

    await expect(startNow(noQueue)).rejects.toBeInstanceOf(ConflictException);
  });

  it('pauses without sending, then resumes with the remaining interval', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);

    await harness.service.tick();
    expect(harness.delivery.sent).toHaveLength(1);

    await harness.service.pause('research-1');
    expect(
      (await harness.service.getState('research-1')).execution?.status,
    ).toBe('PAUSED');

    harness.clock.advance(fiveMinutes());
    await harness.service.tick();
    expect(harness.delivery.sent).toHaveLength(1);

    await harness.service.resume('research-1');
    await harness.service.tick();
    expect(harness.delivery.sent).toHaveLength(2);
  });

  it('pauses and resumes a scheduled execution before its preflight', async () => {
    const harness = createHarness();
    seedLaunchable(harness);

    await startNow(harness);
    await harness.service.pause('research-1');
    await harness.service.tick();
    expect(harness.mailbox.syncs).toBe(0);

    await harness.service.resume('research-1');
    await harness.service.tick();
    expect(harness.mailbox.syncs).toBe(1);
  });

  it('cancels without losing a delivered recipient and returns the rest to the queue', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);
    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(1);

    await harness.service.cancel('research-1');

    const state = await harness.service.getState('research-1');

    expect(state.execution?.status).toBe('CANCELLED');
    expect(state.execution?.stoppedAt).not.toBeNull();
    expect(state.counts.SENT).toBe(1);
    expect(state.counts.PREPARED).toBe(1);
    expect(harness.store.attemptsFor()).toHaveLength(1);

    harness.clock.advance(fiveMinutes());
    await harness.service.tick();
    expect(harness.delivery.sent).toHaveLength(1);
  });

  it('restarts after cancellation and preserves the previous delivery', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);
    await harness.service.tick();
    await harness.service.cancel('research-1');

    const firstRecipient = harness.store.recipientsFor('research-1')[0]!;
    const sentAttempts = harness.store.attemptsFor();

    await startNow(harness);
    expect((await harness.service.getState('research-1')).execution?.status).toBe(
      'SCHEDULED',
    );

    await harness.service.tick();
    const afterPreflight = await harness.service.getState('research-1');

    expect(afterPreflight.execution?.status).toBe('RUNNING');
    expect(afterPreflight.counts.SENT).toBe(1);
    expect(afterPreflight.counts.ELIGIBLE).toBe(1);
    expect(afterPreflight.counts.PREPARED).toBe(0);
    expect(
      harness.store.recipientById(firstRecipient.id)?.status,
    ).toBe('SENT');
    expect(harness.store.attemptsFor()).toHaveLength(
      sentAttempts.length,
    );

    await harness.service.tick();
    expect(harness.delivery.sent).toHaveLength(2);
    expect(
      harness.delivery.sent.filter(
        (send) => send.message.to === firstRecipient.primaryEmail,
      ),
    ).toHaveLength(1);
  });

  it('refuses to start a second active execution and to pause a terminal one', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);

    await expect(startNow(harness)).rejects.toBeInstanceOf(ConflictException);

    await harness.service.cancel('research-1');

    await expect(harness.service.pause('research-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(harness.service.resume('research-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('reports readiness blockers for incomplete configuration', async () => {
    const harness = createHarness();
    seedLaunchable(harness, {
      account: { smtpVerificationStatus: 'NOT_TESTED' },
    });
    harness.store.seedSettings('research-1', {
      emailAccountId: 'account-1',
      subject: null,
      body: null,
      queueSourceRunId: 'run-1',
    });
    harness.policy.configured = false;

    const state = await harness.service.getState('research-1');

    expect(state.readiness.policyConfigured).toBe(false);
    expect(state.readiness.initialEmailConfigured).toBe(false);
    expect(state.readiness.blockingReasons).toContain(
      'SMTP_NOT_VERIFIED',
    );
    expect(state.readiness.blockingReasons).toContain(
      'COMMUNICATION_NOT_CONFIGURED',
    );
    expect(state.readiness.blockingReasons).toContain(
      'POLICY_NOT_CONFIGURED',
    );
  });

  it('rejects lifecycle actions for an unknown research or missing execution', async () => {
    const harness = createHarness();

    await expect(harness.service.getState('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      harness.service.pause('research-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('normalizes manual suppressions, rejects public-provider domains and removes entries', async () => {
    const harness = createHarness();

    await expect(
      harness.service.addSuppression({
        scope: 'EMAIL',
        value: ' Sales@Alpha.test ',
      }),
    ).resolves.toMatchObject({
      scope: 'EMAIL',
      value: 'sales@alpha.test',
      reason: 'MANUAL',
    });

    await expect(
      harness.service.addSuppression({
        scope: 'DOMAIN',
        value: 'gmail.com',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const domain = await harness.service.addSuppression({
      scope: 'DOMAIN',
      value: ' Alpha.TEST ',
    });

    expect(domain).toMatchObject({ scope: 'DOMAIN', value: 'alpha.test' });
    expect(await harness.service.listSuppressions()).toHaveLength(2);

    await expect(
      harness.service.removeSuppression('missing'),
    ).rejects.toBeInstanceOf(NotFoundException);

    await harness.service.removeSuppression(domain.id);
    expect(await harness.service.listSuppressions()).toHaveLength(1);
  });

  it('starts in the future without touching anything before the instant', async () => {
    const harness = createHarness();
    seedLaunchable(harness);

    await harness.service.start({
      researchId: 'research-1',
      mode: 'SCHEDULED',
      scheduledAt: new Date('2026-11-29T12:00:00.000Z'),
      intervalMinutes: 5,
      acknowledgeCoverage: true,
    });

    expect(TEST_NOW).toBe('2026-11-29T08:00:00.000Z');
    expect(harness.store.executionFor('research-1')?.scheduledAt.toISOString()).toBe(
      '2026-11-29T12:00:00.000Z',
    );
  });
});
