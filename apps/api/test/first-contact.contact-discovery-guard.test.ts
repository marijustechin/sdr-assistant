import { describe, expect, it } from 'vitest';

import {
  createHarness,
  seedLaunchable,
  startNow,
} from './first-contact.test-helpers.js';

describe('first-contact Contact Discovery consistency guard', () => {
  it('rejects starting communication while a Contact Discovery run is active', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.store.seedContactDiscoveryActive('research-1');

    await expect(startNow(harness)).rejects.toThrow(
      /Contact Discovery is running for this research/i,
    );

    expect(harness.store.executionFor('research-1')).toBeNull();
    expect(harness.store.calls.createExecution).toBe(0);
  });

  it('exposes the active Contact Discovery run as a readiness blocker', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.store.seedContactDiscoveryActive('research-1');

    const state = await harness.service.getState('research-1');

    expect(state.execution).toBeNull();
    expect(state.readiness.blockingReasons).toContain(
      'CONTACT_DISCOVERY_ACTIVE',
    );
  });
});
