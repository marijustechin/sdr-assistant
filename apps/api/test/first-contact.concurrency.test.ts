import { describe, expect, it } from 'vitest';

import { computeInputFingerprint } from '../src/modules/first-contact/first-contact.fingerprint.js';
import { FIRST_CONTACT_POLICY_VERSION } from '../src/modules/first-contact/first-contact.options.js';
import {
  createHarness,
  EMPTY_EVIDENCE_SIGNATURE,
  runPreflight,
  seedLaunchable,
  startNow,
  type Harness,
} from './first-contact.test-helpers.js';

function seedSecondResearch(harness: Harness): void {
  harness.store.seedResearch('research-2', 'COMPLETED', 'run-2');
  harness.store.seedSettings('research-2', {
    emailAccountId: 'account-1',
    subject: 'Synthetic subject',
    body: 'Synthetic body',
    queueSourceRunId: 'run-2',
  });
  harness.store.seedRecipient({
    researchId: 'research-2',
    sourceRunId: 'run-2',
    domain: 'gamma.test',
    primaryEmail: 'g@gamma.test',
    status: 'ELIGIBLE',
    decision: 'NO_EVIDENCE',
    evidenceSignature: EMPTY_EVIDENCE_SIGNATURE,
  });
}

async function seedRunningExecution(
  harness: Harness,
  researchId: string,
  leaseToken: string,
): Promise<void> {
  const context = await harness.store.loadLaunchContext(researchId);

  if (context.settings === null || context.account === null) {
    throw new Error('Second research is not launchable');
  }

  const fingerprint = computeInputFingerprint({
    policyVersion: FIRST_CONTACT_POLICY_VERSION,
    account: context.account,
    settings: context.settings,
    attachments: context.attachments,
  });
  const now = harness.clock.date;

  harness.store.seedExecution(researchId, {
    status: 'RUNNING',
    scheduledAt: now,
    nextSendAt: now,
    historyRefreshedAt: now,
    inputFingerprint: fingerprint,
    leaseToken,
  });
}

describe('first-contact concurrency', () => {
  it('lets only one tick own an execution through the durable lease', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await startNow(harness);

    await Promise.all([harness.service.tick(), harness.service.tick()]);

    expect(harness.mailbox.syncs).toBe(1);
    expect(
      (await harness.service.getState('research-1')).execution?.status,
    ).toBe('RUNNING');
    expect(harness.store.executionFor('research-1')?.leaseToken).toBeNull();
  });

  it('performs at most one SMTP exchange per tick across separate executions', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);

    seedSecondResearch(harness);
    await seedRunningExecution(harness, 'research-2', 'seed-lease');

    expect(harness.delivery.sent).toHaveLength(0);

    await harness.service.tick();
    expect(harness.delivery.sent).toHaveLength(1);

    await harness.service.tick();
    expect(harness.delivery.sent).toHaveLength(2);

    expect(
      new Set(harness.delivery.sent.map((send) => send.message.to)).size,
    ).toBe(2);
  });

  it('implements a database-level global send mutex with expiry', async () => {
    const harness = createHarness();
    const now = harness.clock.date;
    const expiresAt = new Date(now.getTime() + 60_000);

    await expect(
      harness.store.acquireGlobalSendLock('sender-a', now, expiresAt),
    ).resolves.toBe(true);
    await expect(
      harness.store.acquireGlobalSendLock('sender-b', now, expiresAt),
    ).resolves.toBe(false);
    await expect(
      harness.store.acquireGlobalSendLock('sender-a', now, expiresAt),
    ).resolves.toBe(true);

    await harness.store.releaseGlobalSendLock('sender-b');
    expect(harness.store.lockState()?.ownerToken).toBe('sender-a');

    harness.clock.advance(61_000);
    await expect(
      harness.store.acquireGlobalSendLock(
        'sender-b',
        harness.clock.date,
        new Date(harness.clock.date.getTime() + 60_000),
      ),
    ).resolves.toBe(true);
  });

  it('blocks a company with an unresolved attempt from another research', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);

    harness.store.seedAttempt({
      executionId: 'other-research-execution',
      recipientId: 'other-research-recipient',
      recipientAddress: 'sales@alpha.test',
      recipientDomain: 'alpha.test',
      outcome: 'UNCERTAIN',
      attemptedAt: new Date(harness.clock.date.getTime() - 10 * 60_000),
    });

    await harness.service.tick();

    expect(
      harness.delivery.sent.filter(
        (send) => send.message.to === 'sales@alpha.test',
      ),
    ).toHaveLength(0);
    expect(
      harness.store
        .recipientsFor('research-1')
        .find((recipient) => recipient.domain === 'alpha.test')?.skipReason,
    ).toBe('UNRESOLVED_ATTEMPT');
  });
});
