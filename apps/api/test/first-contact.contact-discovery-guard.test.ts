import { describe, expect, it } from 'vitest';

import {
  createHarness,
  seedLaunchable,
  startNow,
} from './first-contact.test-helpers.js';

describe('first-contact Contact Discovery consistency guard', () => {
  it('rejects starting communication while a Contact Discovery run, including an active resume, is active', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.store.seedContactDiscoveryActive('research-1');

    await expect(startNow(harness)).rejects.toThrow(
      /Contact Discovery is running for this research/i,
    );

    expect(harness.store.executionFor('research-1')).toBeNull();
    expect(harness.store.calls.createExecution).toBe(0);
  });

  it('exposes an active resumed Contact Discovery run as a readiness blocker', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.store.seedContactDiscoveryActive('research-1');

    const state = await harness.service.getState('research-1');

    expect(state.execution).toBeNull();
    expect(state.readiness.blockingReasons).toContain(
      'CONTACT_DISCOVERY_ACTIVE',
    );
  });

  it('blocks activation while a newer Contact Discovery run remains incomplete', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.store.seedContactDiscoveryRuns('research-1', {
      latestRunId: 'run-2',
    });

    await expect(startNow(harness)).rejects.toThrow(
      /newer Contact Discovery run is incomplete/i,
    );

    const state = await harness.service.getState('research-1');
    expect(state.readiness.blockingReasons).toContain(
      'CONTACT_DISCOVERY_INCOMPLETE',
    );
    expect(harness.store.executionFor('research-1')).toBeNull();
  });

  it('blocks activation when the published Contact Discovery run has technical failures', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.store.seedContactDiscoveryRuns('research-1', {
      latestRunId: 'run-1',
      publishedTechnicalFailureCount: 23,
    });

    await expect(startNow(harness)).rejects.toThrow(
      /published Contact Discovery run contains unresolved technical failures/i,
    );

    const state = await harness.service.getState('research-1');
    expect(state.readiness.blockingReasons).toContain(
      'PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE',
    );
    expect(harness.store.executionFor('research-1')).toBeNull();
  });

  it('allows activation when a newer successful publication supersedes historical failed attempts', async () => {
    const harness = createHarness();
    seedLaunchable(harness, { runId: 'run-3' });
    harness.store.seedContactDiscoveryRuns('research-1', {
      latestRunId: 'run-3',
      publishedRunId: 'run-3',
      publishedTechnicalFailureCount: 0,
    });

    const state = await harness.service.getState('research-1');
    expect(state.readiness.blockingReasons).not.toContain(
      'CONTACT_DISCOVERY_INCOMPLETE',
    );
    expect(state.readiness.blockingReasons).not.toContain(
      'PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE',
    );

    await expect(startNow(harness)).resolves.toBeDefined();
  });

  it('restores activation readiness after a successful recovery publication and queue reconciliation', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.store.seedContactDiscoveryRuns('research-1', {
      latestRunId: 'run-2',
      publishedRunId: 'run-1',
    });

    expect(
      (await harness.service.getState('research-1')).readiness.blockingReasons,
    ).toContain('CONTACT_DISCOVERY_INCOMPLETE');

    harness.store.seedRecoveredContactDiscoveryPublication(
      'research-1',
      'run-2',
    );

    const recovered = await harness.service.getState('research-1');
    expect(recovered.readiness.blockingReasons).not.toContain(
      'CONTACT_DISCOVERY_INCOMPLETE',
    );
    expect(recovered.readiness.blockingReasons).not.toContain(
      'PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE',
    );
    await expect(startNow(harness)).resolves.toBeDefined();
  });
});
