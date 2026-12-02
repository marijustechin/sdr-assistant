import { afterEach, describe, expect, it } from 'vitest';

import {
  FIRST_CONTACT_DEMO_RECIPIENTS_ENV,
  FIRST_CONTACT_DEMO_RESEARCH_ENV,
  FirstContactDemoPolicyGate,
  isDemoRecipientAllowedForDelivery,
  isDemoRecipientApproved,
  loadFirstContactDemoConfig,
} from '../src/modules/first-contact/first-contact.demo.js';
import { UnconfiguredFirstContactPolicyGate } from '../src/modules/first-contact/first-contact.policy.adapter.js';
import { FirstContactDeliveryAdapter } from '../src/modules/first-contact/first-contact.delivery.adapter.js';
import type { FirstContactPolicyGate } from '../src/modules/first-contact/first-contact.ports.js';
import type { RecipientPolicyEvidence } from '../src/modules/first-contact/first-contact.types.js';
import {
  createHarness,
  evidence as recipientEvidence,
  runPreflight,
  seedLaunchable,
} from './first-contact.test-helpers.js';

const DEMO_ID = 'demo-first-contact-sdr0128';
const ALLOWED = [
  'owner+demo1@example.test',
  'owner+demo2@example.test',
  'owner+demo3@example.test',
];
const originalResearch = process.env[FIRST_CONTACT_DEMO_RESEARCH_ENV];
const originalRecipients = process.env[FIRST_CONTACT_DEMO_RECIPIENTS_ENV];

function restoreEnv(): void {
  if (originalResearch === undefined) {
    delete process.env[FIRST_CONTACT_DEMO_RESEARCH_ENV];
  } else {
    process.env[FIRST_CONTACT_DEMO_RESEARCH_ENV] = originalResearch;
  }
  if (originalRecipients === undefined) {
    delete process.env[FIRST_CONTACT_DEMO_RECIPIENTS_ENV];
  } else {
    process.env[FIRST_CONTACT_DEMO_RECIPIENTS_ENV] = originalRecipients;
  }
}

function configureDemo(): void {
  process.env[FIRST_CONTACT_DEMO_RESEARCH_ENV] = DEMO_ID;
  process.env[FIRST_CONTACT_DEMO_RECIPIENTS_ENV] = ALLOWED.join(',');
}

function evidence(primaryEmail: string): RecipientPolicyEvidence {
  return {
    recipientId: 'recipient-1',
    domain: 'demo-alpha.test',
    queuePrimaryEmail: primaryEmail,
    primaryEmail,
    selectionReason: 'INDIVIDUAL_CONTACT',
    companyName: 'Alpha Demonstration Company',
    legalName: 'UAB Alpha Demonstration',
    country: 'Lithuania',
    qualificationDecision: 'ACCEPTED',
    profileAssociation: 'MISSING',
    profile: null,
  };
}

afterEach(() => {
  restoreEnv();
});

describe('first-contact demonstration policy', () => {
  it('is absent without an explicit research id and allowlist', () => {
    delete process.env[FIRST_CONTACT_DEMO_RESEARCH_ENV];
    delete process.env[FIRST_CONTACT_DEMO_RECIPIENTS_ENV];
    expect(loadFirstContactDemoConfig()).toBeNull();

    process.env[FIRST_CONTACT_DEMO_RESEARCH_ENV] = DEMO_ID;
    delete process.env[FIRST_CONTACT_DEMO_RECIPIENTS_ENV];
    expect(loadFirstContactDemoConfig()).toBeNull();
  });

  it('does not mask an independently configured commercial policy', () => {
    configureDemo();

    const production: FirstContactPolicyGate = {
      isConfigured: () => true,
      version: () => 'universal-b2b-v1',
      messageFooter: () => 'Commercial footer',
      messageFooterFor: () => 'Commercial footer',
      assertLaunchAllowed: () => ({ allowed: true }),
      assertSendAllowed: () => ({ allowed: true }),
    };
    const gate = new FirstContactDemoPolicyGate(
      loadFirstContactDemoConfig()!,
      production,
    );

    expect(gate.isConfiguredFor(DEMO_ID)).toBe(true);
    expect(gate.isConfiguredFor('commercial-research')).toBe(true);
    expect(gate.versionFor(DEMO_ID)).toBe('demo-v1');
    expect(gate.versionFor('commercial-research')).toBe('universal-b2b-v1');
    expect(
      gate.assertLaunchAllowed({
        researchId: 'commercial-research',
        targetCountry: 'Latvia',
        coverageAcknowledged: true,
      }),
    ).toEqual({ allowed: true });
    expect(
      gate.messageFooterFor({
        researchId: 'commercial-research',
        targetCountry: 'Latvia',
      }),
    ).toBe('Commercial footer');
    expect(
      gate.messageFooterFor({
        researchId: DEMO_ID,
        targetCountry: 'Lithuania',
      }),
    ).toContain('DEMONSTRATION / TEST EMAIL');
  });

  it('is scoped to the demo research and never broadens the production gate', () => {
    configureDemo();
    const gate = new FirstContactDemoPolicyGate(
      loadFirstContactDemoConfig()!,
      new UnconfiguredFirstContactPolicyGate(),
    );

    expect(gate.isConfiguredFor(DEMO_ID)).toBe(true);
    expect(gate.isConfiguredFor('another-research')).toBe(false);
    expect(gate.version()).toBe('demo-v1');
    expect(gate.messageFooter()).toContain('DEMONSTRATION / TEST EMAIL');
    expect(
      gate.messageFooterFor({
        researchId: DEMO_ID,
        targetCountry: 'Lithuania',
      }),
    ).toContain('DEMONSTRATION / TEST EMAIL');
    expect(
      gate.messageFooterFor({
        researchId: 'another-research',
        targetCountry: 'Latvia',
      }),
    ).toBeNull();

    expect(
      gate.assertLaunchAllowed({
        researchId: DEMO_ID,
        targetCountry: 'Lithuania',
        coverageAcknowledged: true,
      }),
    ).toEqual({ allowed: true });
    expect(
      gate.assertLaunchAllowed({
        researchId: 'another-research',
        targetCountry: 'Lithuania',
        coverageAcknowledged: true,
      }),
    ).toMatchObject({ allowed: false, code: 'POLICY_NOT_CONFIGURED' });
    expect(
      gate.assertSendAllowed({
        researchId: DEMO_ID,
        targetCountry: 'Lithuania',
        recipient: evidence(ALLOWED[0]!),
      }),
    ).toEqual({ allowed: true });
    expect(
      gate.assertSendAllowed({
        researchId: DEMO_ID,
        targetCountry: 'Lithuania',
        recipient: evidence('not-allowed@example.test'),
      }),
    ).toMatchObject({
      allowed: false,
      code: 'DEMO_RECIPIENT_NOT_ALLOWED',
    });
    expect(
      gate.assertSendAllowed({
        researchId: 'another-research',
        targetCountry: 'Lithuania',
        recipient: evidence(ALLOWED[0]!),
      }),
    ).toMatchObject({ allowed: false, code: 'POLICY_NOT_CONFIGURED' });
  });

  it('exempts only approved demo recipients from a prior-contact block', async () => {
    process.env[FIRST_CONTACT_DEMO_RESEARCH_ENV] = 'research-1';
    process.env[FIRST_CONTACT_DEMO_RECIPIENTS_ENV] = 'owner@example.test';
    const harness = createHarness();
    seedLaunchable(harness, {
      recipients: [
        { domain: 'alpha.test', primaryEmail: 'owner@example.test' },
      ],
    });
    harness.history.evidence.set(
      'alpha.test',
      recipientEvidence({
        signature: 'prior',
        messageIds: ['prior-message'],
        outboundCount: 1,
      }),
    );

    await runPreflight(harness);

    expect(
      (await harness.service.getState('research-1')).counts.ELIGIBLE,
    ).toBe(1);
    expect(isDemoRecipientApproved('research-1', 'owner@example.test')).toBe(
      true,
    );
    expect(isDemoRecipientApproved('research-1', 'other@example.test')).toBe(
      false,
    );
  });

  it('enforces the allowlist at the transport guard for the demo only', () => {
    configureDemo();

    expect(isDemoRecipientAllowedForDelivery(DEMO_ID, ALLOWED[0]!)).toBe(true);
    expect(
      isDemoRecipientAllowedForDelivery(DEMO_ID, 'not-allowed@example.test'),
    ).toBe(false);
    expect(
      isDemoRecipientAllowedForDelivery('another-research', 'anything@test'),
    ).toBe(true);
  });

  it('rejects a non-allowlisted demo recipient before any SMTP connection', async () => {
    configureDemo();
    let senderCalls = 0;
    let destinationCalls = 0;
    const adapter = new FirstContactDeliveryAdapter(
      {
        async resolve() {
          destinationCalls += 1;
          return { address: '127.0.0.1' };
        },
      } as never,
      {
        async send() {
          senderCalls += 1;
          return { status: 'SENT' };
        },
      } as never,
    );

    const result = await adapter.send({
      researchId: DEMO_ID,
      account: {} as never,
      message: { to: 'not-allowed@example.test' } as never,
    });

    expect(result).toMatchObject({
      outcome: 'FAILED',
      failureCode: 'DEMO_RECIPIENT_NOT_ALLOWED',
    });
    expect(destinationCalls).toBe(0);
    expect(senderCalls).toBe(0);
  });
});
