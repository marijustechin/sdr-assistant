import { describe, expect, it } from 'vitest';

import { OutreachMessageBuilder } from '../src/modules/outreach-email/outreach-message.builder.js';
import { FirstContactService } from '../src/modules/first-contact/first-contact.service.js';
import {
  FIRST_CONTACT_SCHEDULER_ENV,
  isFirstContactSchedulerEnabled,
} from '../src/modules/first-contact/first-contact.options.js';
import {
  createHarness,
  fiveMinutes,
  runPreflight,
  seedLaunchable,
  type Harness,
} from './first-contact.test-helpers.js';

describe('first-contact scheduler enablement', () => {
  it('is disabled by default and requires an explicit true flag', () => {
    expect(isFirstContactSchedulerEnabled({})).toBe(false);
    expect(
      isFirstContactSchedulerEnabled({
        [FIRST_CONTACT_SCHEDULER_ENV]: 'false',
      }),
    ).toBe(false);
    expect(
      isFirstContactSchedulerEnabled({
        [FIRST_CONTACT_SCHEDULER_ENV]: '1',
      }),
    ).toBe(false);
    expect(
      isFirstContactSchedulerEnabled({
        [FIRST_CONTACT_SCHEDULER_ENV]: 'true',
      }),
    ).toBe(true);
    expect(
      isFirstContactSchedulerEnabled({
        [FIRST_CONTACT_SCHEDULER_ENV]: ' TRUE ',
      }),
    ).toBe(true);
  });
});

function restartService(harness: Harness): FirstContactService {
  return new FirstContactService(
    harness.store,
    harness.mailbox,
    harness.history,
    harness.semantic,
    harness.delivery,
    harness.policy,
    harness.messageIds,
    harness.cipher,
    harness.options,
    new OutreachMessageBuilder(),
  );
}

describe('first-contact scheduler', () => {
  it('paces one email per interval and completes immediately after the final recipient', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);

    expect(
      harness.store.executionFor('research-1')?.nextSendAt?.toISOString(),
    ).toBe(harness.clock.date.toISOString());

    await harness.service.tick();
    expect(harness.delivery.sent).toHaveLength(1);

    await harness.service.tick();
    expect(harness.delivery.sent).toHaveLength(1);

    harness.clock.advance(fiveMinutes() - 1);
    await harness.service.tick();
    expect(harness.delivery.sent).toHaveLength(1);

    harness.clock.advance(1);
    await harness.service.tick();
    expect(harness.delivery.sent).toHaveLength(2);

    const state = await harness.service.getState('research-1');
    expect(state.counts.SENT).toBe(2);
    expect(state.execution?.status).toBe('COMPLETED');
    expect(state.execution?.completedAt).not.toBeNull();
    expect(state.execution?.nextSendAt).toBeNull();
  });

  it('resumes from persisted state without a burst after a restart', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);
    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(1);

    // Simulate a process restart followed by a long outage.
    harness.clock.advance(3 * fiveMinutes());
    const restarted = restartService(harness);

    await restarted.tick();

    expect(harness.delivery.sent).toHaveLength(2);
    expect(
      harness.delivery.sent.filter(
        (send) => send.message.to === 'sales@alpha.test',
      ),
    ).toHaveLength(1);

    await restarted.tick();
    expect(harness.delivery.sent).toHaveLength(2);

    harness.clock.advance(fiveMinutes());
    await restarted.tick();

    const state = await restarted.getState('research-1');
    expect(state.execution?.status).toBe('COMPLETED');
  });

  it('re-synchronizes the mailboxes before continuing after a substantial gap', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);

    const syncsBefore = harness.mailbox.syncs;
    const rebuildsBefore = harness.history.rebuilds;
    harness.clock.advance(31 * 60_000);

    await harness.service.tick();

    expect(harness.mailbox.syncs).toBe(syncsBefore + 1);
    expect(harness.history.rebuilds).toBe(rebuildsBefore + 1);
    expect(harness.delivery.sent).toHaveLength(1);
    expect(
      harness.store.executionFor('research-1')?.historyRefreshedAt?.toISOString(),
    ).toBe(harness.clock.date.toISOString());
  });

  it('delays the next send when the freshness recheck fails and recovers later', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);

    harness.clock.advance(31 * 60_000);
    harness.mailbox.throwOnSync = true;

    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(0);
    const delayed = harness.store.executionFor('research-1');
    expect(delayed?.status).toBe('RUNNING');
    expect(delayed?.failureCode).toBe('HISTORY_REFRESH_FAILED');
    expect(delayed?.nextSendAt?.toISOString()).toBe(
      new Date(harness.clock.date.getTime() + 15 * 60_000).toISOString(),
    );

    harness.mailbox.throwOnSync = false;
    harness.clock.advance(15 * 60_000);
    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(1);
    expect(
      harness.store.executionFor('research-1')?.failureCode ?? null,
    ).toBeNull();
  });

  it('skips an execution whose lease is held by another process', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await harness.service.start({
      researchId: 'research-1',
      mode: 'NOW',
      scheduledAt: null,
      intervalMinutes: 5,
      acknowledgeCoverage: true,
    });

    harness.store.seedExecution('research-1', {
      status: 'SCHEDULED',
      leaseToken: 'other-process',
      leaseUntil: new Date(harness.clock.date.getTime() + 60_000),
    });

    await harness.service.tick();

    expect(harness.mailbox.syncs).toBe(0);
    expect(harness.store.executionFor('research-1')?.status).toBe('SCHEDULED');
  });
});
