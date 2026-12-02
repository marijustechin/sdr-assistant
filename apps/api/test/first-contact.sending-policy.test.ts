import { describe, expect, it } from 'vitest';

import { detectOptOut } from '../src/modules/communication-history/communication-history.sanitize.js';
import {
  UNIVERSAL_SENDING_POLICY_VERSION,
  UniversalSendingPolicyGate,
} from '../src/modules/first-contact/universal-sending.policy.js';
import type { RecipientPolicyEvidence } from '../src/modules/first-contact/first-contact.types.js';

function evidence(
  overrides: Partial<RecipientPolicyEvidence> = {},
): RecipientPolicyEvidence {
  return {
    recipientId: 'recipient-1',
    domain: 'alpha-sauna.lt',
    queuePrimaryEmail: 'sales@alpha-sauna.lt',
    primaryEmail: 'sales@alpha-sauna.lt',
    selectionReason: 'SALES_DEPARTMENT',
    companyName: 'Alpha Sauna',
    legalName: null,
    country: null,
    qualificationDecision: 'ACCEPTED',
    profileAssociation: 'MISSING',
    profile: null,
    ...overrides,
  };
}

describe('universal sending policy', () => {
  it('is always configured because no policy/approval document is required', () => {
    const gate = new UniversalSendingPolicyGate();

    expect(gate.isConfigured()).toBe(true);
    expect(gate.version()).toBe(UNIVERSAL_SENDING_POLICY_VERSION);
    expect(gate.messageFooter()).toBeNull();
    expect(
      gate.assertLaunchAllowed({
        researchId: 'research-lt',
        targetCountry: 'Lithuania',
        coverageAcknowledged: true,
      }),
    ).toEqual({ allowed: true });
    expect(
      gate.assertLaunchAllowed({
        researchId: 'research-any',
        targetCountry: 'Germany',
        coverageAcknowledged: true,
      }),
    ).toEqual({ allowed: true });
  });

  it('keeps localized Lithuanian and Latvian footers and adds a generic footer for other markets', () => {
    const gate = new UniversalSendingPolicyGate();
    const lt = gate.messageFooterFor({
      researchId: 'research-lt',
      targetCountry: 'Lithuania',
    });
    const lv = gate.messageFooterFor({
      researchId: 'research-lv',
      targetCountry: 'Latvija',
    });
    const generic = gate.messageFooterFor({
      researchId: 'research-de',
      targetCountry: 'Germany',
    });

    expect(lt).toContain('UAB „Alfasis“');
    expect(lt).toContain('atsisakau');
    expect(lv).toContain('UAB „Alfasis“');
    expect(lv).toContain('atteikties');
    expect(lv).toContain('nesūtiet man vairāk');
    expect(generic).toContain('UAB „Alfasis“');
    expect(generic).toContain('unsubscribe');
    expect(generic).toContain('Article 6(1)(f)');

    expect(
      detectOptOut([
        { id: 'lt', body: 'Atsisakau, nesiųskite man daugiau.' },
      ]).detected,
    ).toBe(true);
    expect(
      detectOptOut([{ id: 'lv', body: 'Lūdzu, nesūtiet man vairāk.' }]).detected,
    ).toBe(true);
  });

  it('allows every prepared recipient without legal, country, ownership or category re-qualification', () => {
    const gate = new UniversalSendingPolicyGate();
    const cases = [
      evidence({
        queuePrimaryEmail: 'individual@example.test',
        primaryEmail: 'individual@example.test',
        selectionReason: 'INDIVIDUAL_CONTACT',
      }),
      evidence({
        domain: 'alpha-kokmateriali.lv',
        queuePrimaryEmail: 'info@alpha-kokmateriali.lv',
        primaryEmail: 'info@alpha-kokmateriali.lv',
        selectionReason: 'GENERAL_MAILBOX',
      }),
      evidence({
        queuePrimaryEmail: 'contact@info.com',
        primaryEmail: 'contact@info.com',
        selectionReason: 'GENERAL_MAILBOX',
      }),
    ];

    for (const recipient of cases) {
      const targetCountry = recipient.domain.endsWith('.lv')
        ? 'Latvia'
        : 'Lithuania';
      const evaluation = gate.evaluate(targetCountry, recipient);

      expect(evaluation).toMatchObject({
        allowed: true,
        tier: 'PREPARED',
        code: 'ALLOWED_PREPARED',
      });
      expect(
        gate.assertSendAllowed({
          researchId: 'research-1',
          targetCountry,
          recipient,
        }),
      ).toMatchObject({ allowed: true });
    }
  });

  it('normalizes a percent-encoded prepared address and uses it for delivery', () => {
    const encoded = evidence({
      queuePrimaryEmail: '%69%6e%66%6f@%70%72%65%73%74%65%6a%61.%6c%74',
      primaryEmail: '%69%6e%66%6f@%70%72%65%73%74%65%6a%61.%6c%74',
    });
    const gate = new UniversalSendingPolicyGate();

    expect(gate.evaluate('Lithuania', encoded)).toMatchObject({
      allowed: true,
      selectedEmail: 'info@presteja.lt',
      selectedEmailReason: 'NORMALIZED',
    });
    expect(
      gate.assertSendAllowed({
        researchId: 'research-1',
        targetCountry: 'Lithuania',
        recipient: encoded,
      }),
    ).toEqual({ allowed: true, recipientEmail: 'info@presteja.lt' });
  });

  it('rejects only an invalid prepared address', () => {
    const gate = new UniversalSendingPolicyGate();
    const invalid = evidence({
      queuePrimaryEmail: 'not-an-email',
      primaryEmail: 'not-an-email',
    });

    expect(gate.evaluate('Lithuania', invalid)).toMatchObject({
      allowed: false,
      code: 'ADDRESS_INVALID',
    });
    expect(
      gate.assertSendAllowed({
        researchId: 'research-1',
        targetCountry: 'Lithuania',
        recipient: invalid,
      }),
    ).toMatchObject({ allowed: false, code: 'ADDRESS_INVALID' });
  });

  it('still requires coverage acknowledgement at launch', () => {
    const gate = new UniversalSendingPolicyGate();

    expect(
      gate.assertLaunchAllowed({
        researchId: 'research-1',
        targetCountry: 'Lithuania',
        coverageAcknowledged: false,
      }),
    ).toMatchObject({ allowed: false, code: 'COVERAGE_NOT_ACKNOWLEDGED' });
  });
});
