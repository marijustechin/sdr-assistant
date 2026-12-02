import { describe, expect, it } from 'vitest';

import type {
  DeliveryResult,
  RecipientRecord,
} from '../src/modules/first-contact/first-contact.types.js';
import {
  createHarness,
  evidence,
  fiveMinutes,
  historyContract,
  runPreflight,
  seedLaunchable,
  semanticDecision,
  type Harness,
} from './first-contact.test-helpers.js';

function recipientByDomain(
  harness: Harness,
  domain: string,
): RecipientRecord | undefined {
  return harness.store
    .recipientsFor('research-1')
    .find((recipient) => recipient.domain === domain);
}

function emailsTo(harness: Harness, address: string): number {
  return harness.delivery.sent.filter(
    (send) => send.message.to === address,
  ).length;
}

const REJECTED: DeliveryResult = {
  outcome: 'FAILED',
  failureCode: 'SMTP_REJECTED',
  failureMessage: 'The mail server rejected the test message.',
};

const UNCERTAIN: DeliveryResult = {
  outcome: 'UNCERTAIN',
  failureCode: 'SMTP_ACCEPTANCE_UNCERTAIN',
  failureMessage: 'Delivery is unknown.',
};

describe('first-contact send', () => {
  it('pre-generates the Message-ID, writes the local outbound message and indexes it', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);

    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(1);

    const message = harness.delivery.sent[0]!.message;
    expect(message.messageId).toBe('<synthetic-1@example.test>');
    expect(message.to).toBe('sales@alpha.test');

    const attempt = harness.store.attemptsFor()[0]!;
    expect(attempt.outcome).toBe('SENT');
    expect(attempt.rfcMessageId).toBe('synthetic-1@example.test');
    expect(attempt.recipientAddress).toBe('sales@alpha.test');
    expect(attempt.recipientDomain).toBe('alpha.test');

    const outbound = harness.store.outboundMessages()[0]!;
    expect(outbound.identityKey).toBe('mid:synthetic-1@example.test');
    expect(outbound.threadKey).toBe('synthetic-1@example.test');
    expect(outbound.rfcMessageId).toBe('synthetic-1@example.test');
    expect(outbound.fromAddress).toBe('sales@example.test');
    expect(outbound.toAddress).toBe('sales@alpha.test');
    expect(new TextDecoder().decode(outbound.bodyCiphertext)).toContain(
      'Synthetic body',
    );
    expect(harness.history.indexedThreads).toEqual([
      { emailAccountId: 'account-1', threadKey: 'synthetic-1@example.test' },
    ]);
    expect(recipientByDomain(harness, 'alpha.test')?.status).toBe('SENT');
  });

  it('records a definitive failure, never retries it and continues with the next recipient', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);
    harness.delivery.results.push(REJECTED);

    await harness.service.tick();

    const alpha = recipientByDomain(harness, 'alpha.test');
    expect(alpha?.status).toBe('FAILED');
    expect(harness.store.attemptsFor()[0]?.outcome).toBe('FAILED');
    expect(harness.store.attemptsFor()[0]?.failureCode).toBe('SMTP_REJECTED');
    expect(harness.store.outboundMessages()).toHaveLength(0);

    harness.clock.advance(fiveMinutes());
    await harness.service.tick();

    expect(recipientByDomain(harness, 'beta.test')?.status).toBe('SENT');
    expect(emailsTo(harness, 'sales@alpha.test')).toBe(1);
    expect(harness.store.attemptsFor()).toHaveLength(2);
  });

  it('records an uncertain acceptance as terminal and never retries it', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);
    harness.delivery.results.push(UNCERTAIN);

    await harness.service.tick();

    expect(recipientByDomain(harness, 'alpha.test')?.status).toBe('UNCERTAIN');
    expect(harness.store.attemptsFor()[0]?.outcome).toBe('UNCERTAIN');
    expect(harness.store.outboundMessages()).toHaveLength(0);

    harness.clock.advance(fiveMinutes());
    await harness.service.tick();

    expect(recipientByDomain(harness, 'beta.test')?.status).toBe('SENT');
    expect(emailsTo(harness, 'sales@alpha.test')).toBe(1);
  });

  it('never retries after SMTP acceptance when the outcome could not be persisted', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);
    harness.store.failNextFinish = true;

    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(1);
    expect(harness.store.attemptsFor()[0]?.outcome).toBe('SENDING');
    expect(harness.store.outboundMessages()).toHaveLength(0);

    harness.clock.advance(61_000);
    await harness.service.tick();

    const attempt = harness.store.attemptsFor()[0];
    expect(attempt?.outcome).toBe('UNCERTAIN');
    expect(attempt?.failureCode).toBe('SEND_INTERRUPTED');
    expect(recipientByDomain(harness, 'alpha.test')?.status).toBe('UNCERTAIN');
    expect(emailsTo(harness, 'sales@alpha.test')).toBe(1);
    expect(harness.delivery.sent).toHaveLength(1);

    harness.clock.advance(fiveMinutes());
    await harness.service.tick();
    expect(recipientByDomain(harness, 'beta.test')?.status).toBe('SENT');
    expect(emailsTo(harness, 'sales@alpha.test')).toBe(1);
  });

  it('preserves a valid DIFFERENT_SUBJECT decision when the evidence is unchanged', async () => {
    const harness = createHarness();
    seedLaunchable(harness, {
      recipients: [
        { domain: 'alpha.test', primaryEmail: 'a@alpha.test' },
        { domain: 'beta.test', primaryEmail: 'b@beta.test' },
      ],
    });
    harness.history.contract = historyContract([
      { domain: 'alpha.test', outboundMessageIds: ['m1'] },
      { domain: 'beta.test' },
    ]);
    harness.semantic.decisions.set(
      'alpha.test',
      semanticDecision('DIFFERENT_SUBJECT', { evidenceMessageIds: ['m1'] }),
    );

    await runPreflight(harness);

    expect(recipientByDomain(harness, 'alpha.test')?.decision).toBe(
      'DIFFERENT_SUBJECT',
    );
    const callsAfterPreflight = harness.semantic.calls.length;

    await harness.service.tick();

    expect(recipientByDomain(harness, 'alpha.test')?.status).toBe('SENT');
    expect(harness.semantic.calls).toHaveLength(callsAfterPreflight);
  });

  it('reassesses changed evidence and skips the company when it is no longer different', async () => {
    const harness = createHarness();
    seedLaunchable(harness, {
      recipients: [
        { domain: 'alpha.test', primaryEmail: 'a@alpha.test' },
        { domain: 'beta.test', primaryEmail: 'b@beta.test' },
      ],
    });
    harness.history.contract = historyContract([
      { domain: 'alpha.test', outboundMessageIds: ['m1'] },
      { domain: 'beta.test' },
    ]);
    harness.semantic.decisions.set(
      'alpha.test',
      semanticDecision('DIFFERENT_SUBJECT', { evidenceMessageIds: ['m1'] }),
    );
    await runPreflight(harness);

    harness.history.evidence.set(
      'alpha.test',
      evidence({
        signature: 'changed-signature',
        messageIds: ['m1', 'm2'],
        outboundCount: 1,
      }),
    );
    harness.semantic.decisions.set(
      'alpha.test',
      semanticDecision('SAME_SUBJECT', { evidenceMessageIds: ['m1', 'm2'] }),
    );

    await harness.service.tick();

    expect(emailsTo(harness, 'a@alpha.test')).toBe(0);
    expect(recipientByDomain(harness, 'alpha.test')?.status).toBe('SKIPPED');
    expect(recipientByDomain(harness, 'alpha.test')?.skipReason).toBe(
      'PREVIOUSLY_CONTACTED',
    );
    expect(recipientByDomain(harness, 'beta.test')?.status).toBe('SENT');
  });

  it('skips a company whose relevant inbound body cannot be checked', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);

    harness.history.evidence.set(
      'alpha.test',
      evidence({
        signature: 'incomplete-body',
        inboundCount: 1,
        inboundBodyIncomplete: true,
      }),
    );

    await harness.service.tick();

    expect(emailsTo(harness, 'sales@alpha.test')).toBe(0);
    expect(recipientByDomain(harness, 'alpha.test')?.skipReason).toBe(
      'PREVIOUS_CONTACT_UNVERIFIABLE',
    );
  });

  it('blocks an unresolved attempt from another research', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);
    harness.store.seedAttempt({
      recipientAddress: 'sales@alpha.test',
      recipientDomain: 'alpha.test',
      outcome: 'UNCERTAIN',
    });

    await harness.service.tick();

    expect(emailsTo(harness, 'sales@alpha.test')).toBe(0);
    expect(recipientByDomain(harness, 'alpha.test')?.skipReason).toBe(
      'UNRESOLVED_ATTEMPT',
    );
    expect(recipientByDomain(harness, 'beta.test')?.status).toBe('SENT');
  });

  it('rechecks suppression immediately before sending', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);
    harness.store.seedSuppression({
      scope: 'EMAIL',
      value: 'sales@alpha.test',
    });

    await harness.service.tick();

    expect(emailsTo(harness, 'sales@alpha.test')).toBe(0);
    expect(recipientByDomain(harness, 'alpha.test')?.skipReason).toBe(
      'SUPPRESSED',
    );
    expect(recipientByDomain(harness, 'beta.test')?.status).toBe('SENT');
  });

  it('checks incremental mailbox freshness before the SMTP exchange', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);
    harness.mailbox.accountSyncs = 0;

    await harness.service.tick();

    expect(harness.mailbox.accountSyncs).toBe(1);
    expect(harness.delivery.sent).toHaveLength(1);
  });

  it('fails closed when the pre-send freshness check cannot complete', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);
    harness.mailbox.throwOnAccountSync = true;

    await harness.service.tick();

    const state = await harness.service.getState('research-1');
    const alpha = recipientByDomain(harness, 'alpha.test');

    expect(harness.delivery.sent).toHaveLength(0);
    expect(state.execution?.status).toBe('RUNNING');
    expect(state.execution?.failureCode).toBe('HISTORY_REFRESH_FAILED');
    expect(alpha?.status).toBe('ELIGIBLE');
  });

  it('rechecks suppression on a policy-selected address', async () => {
    const harness = createHarness();
    seedLaunchable(harness, {
      recipients: [{ domain: 'alpha.test', primaryEmail: 'sales@alpha.test' }],
    });
    await runPreflight(harness);
    harness.policy.send = {
      allowed: true,
      recipientEmail: 'info@alpha.test',
    };
    harness.store.seedSuppression({
      scope: 'EMAIL',
      value: 'info@alpha.test',
    });

    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(0);
    expect(recipientByDomain(harness, 'alpha.test')?.skipReason).toBe(
      'SUPPRESSED',
    );
  });

  it('completes immediately after processing the final recipient', async () => {
    const harness = createHarness();
    seedLaunchable(harness, {
      recipients: [{ domain: 'alpha.test', primaryEmail: 'sales@alpha.test' }],
    });
    await runPreflight(harness);

    await harness.service.tick();

    const state = await harness.service.getState('research-1');

    expect(state.execution?.status).toBe('COMPLETED');
    expect(state.execution?.completedAt).not.toBeNull();
    expect(state.execution?.nextSendAt).toBeNull();
    expect(state.counts.SENT).toBe(1);
    expect(state.counts.ELIGIBLE).toBe(0);
    expect(harness.store.attemptsFor()).toHaveLength(1);
  });

  it('records the effective policy-selected address on delivery', async () => {
    const harness = createHarness();
    seedLaunchable(harness, {
      recipients: [{ domain: 'alpha.test', primaryEmail: 'sales@alpha.test' }],
    });
    await runPreflight(harness);
    harness.policy.send = {
      allowed: true,
      recipientEmail: 'info@alpha.test',
    };

    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(1);
    expect(harness.delivery.sent[0]?.message.to).toBe('info@alpha.test');
    expect(harness.store.attemptsFor()[0]?.recipientAddress).toBe(
      'info@alpha.test',
    );
    expect(harness.store.outboundMessages()[0]?.toAddress).toBe(
      'info@alpha.test',
    );
  });

  it('does not bypass prior contact through a policy-selected address', async () => {
    const harness = createHarness();
    seedLaunchable(harness, {
      recipients: [{ domain: 'alpha.test', primaryEmail: 'sales@alpha.test' }],
    });
    await runPreflight(harness);
    harness.policy.send = {
      allowed: true,
      recipientEmail: 'info@beta.test',
    };
    harness.history.evidence.set(
      'beta.test',
      evidence({
        signature: 'prior',
        messageIds: ['m-prior'],
        outboundCount: 1,
      }),
    );

    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(0);
    expect(recipientByDomain(harness, 'alpha.test')?.skipReason).toBe(
      'PREVIOUS_CONTACT_UNVERIFIABLE',
    );
  });

  it('fails closed when the account or composition changed after preflight', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);

    harness.store.seedAccountPatch('account-1', {
      signatureName: 'Changed closing',
    });

    await harness.service.tick();

    const state = await harness.service.getState('research-1');
    expect(state.execution?.status).toBe('FAILED');
    expect(state.execution?.failureCode).toBe('CONFIGURATION_CHANGED');
    expect(harness.delivery.sent).toHaveLength(0);
  });

  it('serializes SMTP exchanges through the database-backed global lock', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);

    harness.store.seedLock(
      'another-process',
      new Date(harness.clock.date.getTime() + 60_000),
    );

    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(0);
    expect(harness.store.attemptsFor()).toHaveLength(0);

    harness.clock.advance(61_000);
    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(1);
  });

  it('fails closed on the send policy without sending anything', async () => {
    const blocked = createHarness();
    seedLaunchable(blocked);
    await runPreflight(blocked);
    blocked.policy.send = {
      allowed: false,
      code: 'POLICY_BLOCKED',
      message: 'No approved policy for this recipient.',
    };

    await blocked.service.tick();

    expect(blocked.delivery.sent).toHaveLength(0);
    expect(recipientByDomain(blocked, 'alpha.test')?.skipReason).toBe(
      'POLICY_BLOCKED',
    );
    expect(recipientByDomain(blocked, 'beta.test')?.skipReason).toBe(
      'POLICY_BLOCKED',
    );
    expect((await blocked.service.getState('research-1')).execution?.status).toBe(
      'COMPLETED',
    );

    const unconfigured = createHarness();
    seedLaunchable(unconfigured);
    await runPreflight(unconfigured);
    unconfigured.policy.send = {
      allowed: false,
      code: 'POLICY_NOT_CONFIGURED',
      message: 'No policy.',
    };

    await unconfigured.service.tick();

    const state = await unconfigured.service.getState('research-1');
    expect(state.execution?.status).toBe('FAILED');
    expect(state.execution?.failureCode).toBe('POLICY_NOT_CONFIGURED');
    expect(unconfigured.delivery.sent).toHaveLength(0);
  });

  it('skips an invalid prepared address without sending', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await runPreflight(harness);
    harness.policy.send = {
      allowed: false,
      code: 'ADDRESS_INVALID',
      message: 'The prepared address is invalid.',
    };

    await harness.service.tick();

    expect(harness.delivery.sent).toHaveLength(0);
    expect(recipientByDomain(harness, 'alpha.test')?.skipReason).toBe(
      'ADDRESS_INVALID',
    );
    expect(recipientByDomain(harness, 'beta.test')?.skipReason).toBe(
      'ADDRESS_INVALID',
    );
  });

  it('appends the policy footer to the transmitted and stored message', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.policy.footer =
      'Synthetic Trading UAB, Synthetic address, company code 123456789. Reply “atsisakau” to opt out.';
    await runPreflight(harness);

    await harness.service.tick();

    const message = harness.delivery.sent[0]!.message;
    const stored = harness.store.outboundMessages()[0]!;
    const storedText = new TextDecoder().decode(stored.bodyCiphertext);

    expect(message.text).toContain('Synthetic Trading UAB');
    expect(message.text).toContain('atsisakau');
    expect(message.html).toContain('Synthetic Trading UAB');
    expect(storedText).toContain('Synthetic Trading UAB');
    expect(storedText).toContain('atsisakau');
  });

  it('prefers the jurisdiction-localized policy footer for the research country', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.policy.footer = 'Fallback footer.';
    harness.policy.footerFor =
      'Synthetic SIA, Rīga. Reply “nesūtiet man vairāk” to opt out.';
    await runPreflight(harness);

    await harness.service.tick();

    const message = harness.delivery.sent[0]!.message;
    const stored = harness.store.outboundMessages()[0]!;
    const storedText = new TextDecoder().decode(stored.bodyCiphertext);

    expect(harness.policy.footerInputs.at(-1)).toEqual({
      researchId: 'research-1',
      targetCountry: 'Lithuania',
    });
    expect(message.text).toContain('nesūtiet man vairāk');
    expect(message.text).not.toContain('Fallback footer.');
    expect(message.html).toContain('nesūtiet man vairāk');
    expect(storedText).toContain('nesūtiet man vairāk');
  });

  it('persists an opt-out arriving during a running execution and sends nothing more to that recipient', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.history.contract = historyContract([
      { domain: 'alpha.test', outboundMessageIds: ['m0'] },
      { domain: 'beta.test' },
    ]);
    harness.history.evidence.set(
      'alpha.test',
      evidence({
        signature: 'initial',
        messageIds: ['m0'],
        outboundCount: 1,
      }),
    );
    harness.semantic.decisions.set(
      'alpha.test',
      semanticDecision('DIFFERENT_SUBJECT', {
        evidenceMessageIds: ['m0'],
      }),
    );

    await runPreflight(harness);
    expect(recipientByDomain(harness, 'alpha.test')?.status).toBe('ELIGIBLE');

    harness.mailbox.accountSyncs = 0;
    harness.mailbox.onAccountSync = () => {
      harness.history.evidence.set(
        'alpha.test',
        evidence({
          signature: 'optout',
          messageIds: ['m-optout'],
          inboundCount: 1,
          outboundCount: 1,
        }),
      );
      harness.semantic.decisions.set(
        'alpha.test',
        semanticDecision('SAME_SUBJECT', {
          optOut: true,
          optOutMessageIds: ['m-optout'],
          evidenceMessageIds: ['m-optout'],
        }),
      );
      harness.history.senders.set('m-optout', 'sales@alpha.test');
    };

    await harness.service.tick();

    const alpha = recipientByDomain(harness, 'alpha.test');
    const suppression = harness.store
      .suppressionsFor()
      .find((row) => row.value === 'sales@alpha.test');

    expect(harness.mailbox.accountSyncs).toBe(1);
    expect(alpha?.status).toBe('SKIPPED');
    expect(alpha?.skipReason).toBe('OPTED_OUT');
    expect(emailsTo(harness, 'sales@alpha.test')).toBe(0);
    expect(emailsTo(harness, 'info@beta.test')).toBe(1);
    expect(suppression).toMatchObject({
      scope: 'EMAIL',
      value: 'sales@alpha.test',
      reason: 'OPT_OUT',
      sourceMessageId: 'm-optout',
    });
  });
});
