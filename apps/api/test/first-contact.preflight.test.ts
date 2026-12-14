import { describe, expect, it } from 'vitest';

import type { CoverageSnapshot } from '../src/modules/first-contact/first-contact.types.js';
import {
  completeCoverage,
  createHarness,
  historyContract,
  incompleteCoverage,
  runPreflight,
  seedLaunchable,
  semanticDecision,
  startNow,
  TEST_NOW,
} from './first-contact.test-helpers.js';

describe('first-contact preflight', () => {
  it('fails closed when the Sent history is not complete', async () => {
    const harness = createHarness();
    const { account } = seedLaunchable(harness);
    harness.mailbox.coverage = incompleteCoverage(account);

    await startNow(harness);
    await harness.service.tick();

    const state = await harness.service.getState('research-1');

    expect(state.execution?.status).toBe('FAILED');
    expect(state.execution?.failureCode).toBe('HISTORY_INCOMPLETE');
    expect(state.counts.PREPARED).toBe(2);
    expect(state.counts.ELIGIBLE).toBe(0);

    const snapshot = state.execution?.coverageSnapshot as CoverageSnapshot;
    expect(snapshot.complete).toBe(false);
    expect(snapshot.accounts[0]?.sentFolderFound).toBe(false);
  });

  it('fails closed when mailbox synchronization throws', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.mailbox.throwOnSync = true;

    await startNow(harness);
    await harness.service.tick();

    const state = await harness.service.getState('research-1');

    expect(state.execution?.status).toBe('FAILED');
    expect(state.execution?.failureCode).toBe('MAILBOX_SYNC_FAILED');
    expect(state.counts.ELIGIBLE).toBe(0);
  });

  it('fails closed when the history rebuild or contract load fails', async () => {
    const brokenRebuild = createHarness();
    seedLaunchable(brokenRebuild);
    brokenRebuild.history.throwOnRebuild = true;

    await startNow(brokenRebuild);
    await brokenRebuild.service.tick();

    expect(
      (await brokenRebuild.service.getState('research-1')).execution
        ?.failureCode,
    ).toBe('HISTORY_REBUILD_FAILED');

    const brokenContract = createHarness();
    seedLaunchable(brokenContract);
    brokenContract.history.throwOnContract = true;

    await startNow(brokenContract);
    await brokenContract.service.tick();

    expect(
      (await brokenContract.service.getState('research-1')).execution
        ?.failureCode,
    ).toBe('HISTORY_INCOMPLETE');
  });

  it('fails closed when no enabled mailbox exists', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.mailbox.coverage = {
      complete: false,
      failureCode: 'NO_ENABLED_ACCOUNT',
      accounts: [],
    };

    await startNow(harness);
    await harness.service.tick();

    expect(
      (await harness.service.getState('research-1')).execution?.failureCode,
    ).toBe('EMAIL_ACCOUNT_UNAVAILABLE');
  });

  it('fails closed when the sending policy becomes unconfigured', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    await startNow(harness);

    harness.policy.configured = false;
    await harness.service.tick();

    expect(
      (await harness.service.getState('research-1')).execution?.failureCode,
    ).toBe('POLICY_NOT_CONFIGURED');
  });

  it('skips policy-ineligible recipient categories during preflight', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.policy.send = {
      allowed: false,
      code: 'RECIPIENT_CATEGORY_UNSUPPORTED',
      message: 'The category is not supported.',
    };

    await startNow(harness);
    await harness.service.tick();

    const state = await harness.service.getState('research-1');
    const recipients = harness.store.recipientsFor('research-1');

    expect(state.execution?.status).toBe('COMPLETED');
    expect(state.counts.ELIGIBLE).toBe(0);
    expect(state.counts.SKIPPED).toBe(2);
    expect(recipients.every((row) => row.skipReason === 'POLICY_BLOCKED')).toBe(
      true,
    );
    expect(harness.policy.sendInputs).toHaveLength(2);
    expect(harness.policy.sendInputs[0]).toMatchObject({
      targetCountry: 'Lithuania',
      recipient: {
        domain: 'alpha.test',
        selectionReason: 'SALES_DEPARTMENT',
        legalName: 'UAB Synthetic',
        country: 'Lithuania',
        qualificationDecision: 'ACCEPTED',
      },
    });
  });

  it('skips an invalid prepared address with a concrete ADDRESS_INVALID reason', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.policy.send = {
      allowed: false,
      code: 'ADDRESS_INVALID',
      message: 'The prepared address is invalid.',
    };

    await startNow(harness);
    await harness.service.tick();

    const recipients = harness.store.recipientsFor('research-1');
    expect(recipients.every((row) => row.status === 'SKIPPED')).toBe(true);
    expect(recipients.every((row) => row.skipReason === 'ADDRESS_INVALID')).toBe(
      true,
    );
  });

  it('keeps suppression authoritative over the policy gate', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.store.seedSuppression({
      scope: 'EMAIL',
      value: 'sales@alpha.test',
    });
    harness.policy.send = {
      allowed: false,
      code: 'RECIPIENT_CATEGORY_UNSUPPORTED',
      message: 'The category is not supported.',
    };

    await startNow(harness);
    await harness.service.tick();

    const alpha = harness.store
      .recipientsFor('research-1')
      .find((row) => row.domain === 'alpha.test');
    const beta = harness.store
      .recipientsFor('research-1')
      .find((row) => row.domain === 'beta.test');

    expect(alpha?.skipReason).toBe('SUPPRESSED');
    expect(beta?.skipReason).toBe('POLICY_BLOCKED');
  });

  it('maps semantic and deterministic evidence to the accepted eligibility policy', async () => {
    const harness = createHarness();
    seedLaunchable(harness, {
      recipients: [
        { domain: 'alpha.test', primaryEmail: 'a@alpha.test' },
        { domain: 'beta.test', primaryEmail: 'b@beta.test' },
        { domain: 'gamma.test', primaryEmail: 'g@gamma.test' },
        { domain: 'delta.test', primaryEmail: 'd@delta.test' },
      ],
    });
    harness.history.contract = historyContract([
      { domain: 'alpha.test', outboundMessageIds: ['m1'] },
      { domain: 'beta.test', inboundMessageIds: ['m2'] },
      { domain: 'gamma.test', outboundMessageIds: ['m3'] },
      { domain: 'delta.test', outboundMessageIds: ['m4'] },
    ]);
    harness.semantic.decisions.set(
      'alpha.test',
      semanticDecision('SAME_SUBJECT', { evidenceMessageIds: ['m1'] }),
    );
    harness.semantic.decisions.set(
      'gamma.test',
      semanticDecision('DIFFERENT_SUBJECT', { evidenceMessageIds: ['m3'] }),
    );
    harness.semantic.decisions.set(
      'delta.test',
      semanticDecision('INVALID', {
        historyComplete: false,
        invalidCode: 'HISTORY_INCOMPLETE',
      }),
    );

    await runPreflight(harness);

    const state = await harness.service.getState('research-1');
    const byDomain = new Map(
      harness.store
        .recipientsFor('research-1')
        .map((recipient) => [recipient.domain, recipient]),
    );

    expect(state.execution?.status).toBe('RUNNING');
    expect(state.counts.ELIGIBLE).toBe(1);
    expect(state.counts.SKIPPED).toBe(3);
    expect(byDomain.get('alpha.test')?.status).toBe('SKIPPED');
    expect(byDomain.get('alpha.test')?.skipReason).toBe(
      'PREVIOUSLY_CONTACTED',
    );
    expect(byDomain.get('beta.test')?.status).toBe('SKIPPED');
    expect(byDomain.get('beta.test')?.skipReason).toBe('PRIOR_INBOUND');
    expect(byDomain.get('gamma.test')?.status).toBe('ELIGIBLE');
    expect(byDomain.get('gamma.test')?.decision).toBe('DIFFERENT_SUBJECT');
    expect(byDomain.get('delta.test')?.status).toBe('SKIPPED');
    expect(byDomain.get('delta.test')?.skipReason).toBe(
      'PREVIOUS_CONTACT_UNVERIFIABLE',
    );

    // One preloaded contract for the whole batch, and it is passed on.
    expect(harness.history.contractLoads).toBe(1);
    expect(harness.semantic.calls).toHaveLength(4);
    expect(harness.semantic.calls.every((call) => call.hasContract)).toBe(true);
  });

  it('uses known product identity before semantic subject similarity', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.history.contract = historyContract([
      { domain: 'alpha.test', outboundMessageIds: ['m1'] },
      { domain: 'beta.test', outboundMessageIds: ['m2'] },
    ]);
    harness.history.priorProducts.set('alpha.test', ['test-product']);
    harness.history.priorProducts.set('beta.test', ['other-product']);
    harness.semantic.decisions.set(
      'alpha.test',
      semanticDecision('DIFFERENT_SUBJECT'),
    );
    harness.semantic.decisions.set(
      'beta.test',
      semanticDecision('SAME_SUBJECT'),
    );

    await startNow(harness);
    await harness.service.tick();

    const recipients = harness.store.recipientsFor('research-1');
    const alpha = recipients.find((row) => row.domain === 'alpha.test');
    const beta = recipients.find((row) => row.domain === 'beta.test');

    expect(alpha?.status).toBe('SKIPPED');
    expect(alpha?.decision).toBe('SAME_PRODUCT');
    expect(alpha?.skipReason).toBe('PREVIOUSLY_CONTACTED');

    expect(beta?.status).toBe('ELIGIBLE');
    expect(beta?.decision).toBe('DIFFERENT_PRODUCT');
    expect(beta?.skipReason).toBeNull();

    // Same product is decided deterministically; only the different-product
    // recipient needs the semantic opt-out/completeness check.
    expect(harness.semantic.calls).toHaveLength(1);
    expect(harness.semantic.calls[0]?.companyDomain).toBe('beta.test');
  });

  it('persists an opt-out at the exact sender address and skips the company', async () => {
    const harness = createHarness();
    seedLaunchable(harness, {
      recipients: [{ domain: 'alpha.test', primaryEmail: 'a@alpha.test' }],
    });
    harness.history.contract = historyContract([
      { domain: 'alpha.test', outboundMessageIds: ['m1'] },
    ]);
    harness.semantic.decisions.set(
      'alpha.test',
      semanticDecision('SAME_SUBJECT', {
        optOut: true,
        optOutMessageIds: ['m1'],
      }),
    );
    harness.history.senders.set('m1', 'Owner@Alpha.test');

    await runPreflight(harness);

    const state = await harness.service.getState('research-1');
    const recipients = harness.store.recipientsFor('research-1');
    const suppressions = harness.store.suppressionsFor();

    expect(state.counts.SKIPPED).toBe(1);
    expect(recipients[0]?.skipReason).toBe('OPTED_OUT');
    expect(state.suppressionCount).toBe(1);
    expect(suppressions[0]).toMatchObject({
      scope: 'EMAIL',
      value: 'owner@alpha.test',
      reason: 'OPT_OUT',
      sourceMessageId: 'm1',
    });
  });

  it('suppresses the recipient address when opt-out evidence has no sender mapping', async () => {
    const harness = createHarness();
    seedLaunchable(harness, {
      recipients: [{ domain: 'alpha.test', primaryEmail: 'a@alpha.test' }],
    });
    harness.history.contract = historyContract([
      { domain: 'alpha.test', outboundMessageIds: ['m1'] },
    ]);
    harness.semantic.decisions.set(
      'alpha.test',
      semanticDecision('SAME_SUBJECT', {
        optOut: true,
        optOutMessageIds: ['m1'],
      }),
    );

    await runPreflight(harness);

    const suppressions = harness.store.suppressionsFor();
    const recipient = harness.store.recipientsFor('research-1')[0];

    expect(suppressions[0]).toMatchObject({
      scope: 'EMAIL',
      value: 'a@alpha.test',
      reason: 'OPT_OUT',
      sourceMessageId: 'm1',
    });
    expect(suppressions[0]?.note).toContain('could not be mapped');
    expect(recipient?.skipReason).toBe('OPTED_OUT');
  });

  it('blocks a manually suppressed recipient before any semantic call', async () => {
    const harness = createHarness();
    seedLaunchable(harness);
    harness.store.seedSuppression({
      scope: 'EMAIL',
      value: 'sales@alpha.test',
    });

    await runPreflight(harness);

    const alpha = harness.store
      .recipientsFor('research-1')
      .find((recipient) => recipient.domain === 'alpha.test');

    expect(alpha?.status).toBe('SKIPPED');
    expect(alpha?.skipReason).toBe('SUPPRESSED');
    expect(harness.semantic.calls).toHaveLength(0);
  });

  it('records the acknowledged coverage snapshot with its limitations', async () => {
    const harness = createHarness();
    const { account } = seedLaunchable(harness);
    harness.mailbox.coverage = completeCoverage(account, {
      emailAddress: 'sales@example.test',
    });

    await runPreflight(harness);

    const snapshot = (await harness.service.getState('research-1')).execution
      ?.coverageSnapshot as CoverageSnapshot;

    expect(snapshot.complete).toBe(true);
    expect(snapshot.acknowledgedAt).toBe(TEST_NOW);
    expect(snapshot.accounts).toHaveLength(1);
    expect(snapshot.limitations.join(' ')).toContain('Consolva');
    expect(snapshot.messageCount).toBe(0);
  });
});
