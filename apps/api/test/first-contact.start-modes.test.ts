import { describe, expect, it } from 'vitest';

import { FirstContactScheduler } from '../src/modules/first-contact/first-contact.scheduler.js';
import { FirstContactService } from '../src/modules/first-contact/first-contact.service.js';
import { UniversalSendingPolicyGate } from '../src/modules/first-contact/universal-sending.policy.js';
import { OutreachMessageBuilder } from '../src/modules/outreach-email/outreach-message.builder.js';
import {
  createHarness,
  seedLaunchable,
  type Harness,
} from './first-contact.test-helpers.js';

function universalService(harness: Harness): {
  service: FirstContactService;
  scheduler: FirstContactScheduler;
} {
  const options = { ...harness.options, schedulerEnabled: true };
  const service = new FirstContactService(
    harness.store,
    harness.mailbox,
    harness.history,
    harness.semantic,
    harness.delivery,
    new UniversalSendingPolicyGate(),
    harness.messageIds,
    harness.cipher,
    options,
    new OutreachMessageBuilder(),
  );

  return {
    service,
    scheduler: new FirstContactScheduler(service, options),
  };
}

describe('universal policy start modes', () => {
  it('starts now without POLICY_NOT_CONFIGURED and enters automatic processing', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    const { service } = universalService(harness);

    const started = await service.start({
      researchId: 'research-1',
      mode: 'NOW',
      scheduledAt: null,
      intervalMinutes: 5,
      acknowledgeCoverage: true,
    });

    expect(started.execution?.status).toBe('SCHEDULED');
    expect(started.readiness.policyConfigured).toBe(true);
    expect(started.readiness.blockingReasons).not.toContain(
      'POLICY_NOT_CONFIGURED',
    );

    await service.tick();
    if (harness.delivery.sent.length === 0) {
      await service.tick();
    }

    const state = await service.getState('research-1');
    expect(['RUNNING', 'COMPLETED']).toContain(state.execution?.status);
    expect(state.execution?.failureCode).toBeNull();
    expect(harness.delivery.sent).toHaveLength(1);
  });

  it('processes a due scheduled start automatically through the scheduler', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    const { service, scheduler } = universalService(harness);

    const scheduled = await service.start({
      researchId: 'research-1',
      mode: 'SCHEDULED',
      scheduledAt: new Date(harness.clock.date.getTime() + 60_000),
      intervalMinutes: 5,
      acknowledgeCoverage: true,
    });

    expect(scheduled.execution?.status).toBe('SCHEDULED');
    await service.tick();
    expect(harness.delivery.sent).toHaveLength(0);

    harness.clock.advance(60_000);
    await scheduler.runOnce();
    if (harness.delivery.sent.length === 0) {
      await scheduler.runOnce();
    }

    const state = await service.getState('research-1');
    expect(state.execution?.status).toBe('RUNNING');
    expect(state.execution?.failureCode).toBeNull();
    expect(harness.delivery.sent).toHaveLength(1);
  });
});
