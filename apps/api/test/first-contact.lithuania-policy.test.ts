import { describe, expect, it } from 'vitest';

import {
  LITHUANIA_B2B_POLICY_ENV,
  LithuaniaB2BPolicyGate,
  isLithuania,
  loadLithuaniaB2BPolicyConfig,
  parseLithuaniaB2BPolicyConfig,
  type LithuaniaB2BPolicyConfig,
} from '../src/modules/first-contact/lithuania-b2b.policy.js';
import type { RecipientPolicyEvidence } from '../src/modules/first-contact/first-contact.types.js';

const CONFIG: LithuaniaB2BPolicyConfig = {
  approval: {
    approvedAt: '2026-11-29T00:00:00.000Z',
    approvedBy: 'Synthetic owner',
    reference: 'SDR-012.4 synthetic policy approval',
  },
  controller: {
    legalName: 'Synthetic Trading UAB',
    registrationCode: '123456789',
    address: 'Synthetic address, Vilnius, Lithuania',
    privacyNoticeUrl: 'https://example.test/privacy',
    privacyContactEmail: 'privacy@example.test',
  },
  legalBasis: {
    type: 'LEGITIMATE_INTERESTS',
    assessmentReference: 'Synthetic LIA reference',
  },
  language: 'lt-LT',
};

function recipient(
  overrides: Partial<RecipientPolicyEvidence> = {},
): RecipientPolicyEvidence {
  return {
    recipientId: 'recipient-1',
    domain: 'alpha-sauna.lt',
    primaryEmail: 'sales@alpha-sauna.lt',
    selectionReason: 'SALES_DEPARTMENT',
    companyName: 'Alpha Sauna',
    legalName: 'UAB Alpha Sauna',
    country: 'Lithuania',
    qualificationDecision: 'ACCEPTED',
    ...overrides,
  };
}

function decision(
  overrides: Partial<RecipientPolicyEvidence> = {},
  targetCountry = 'Lithuania',
) {
  return new LithuaniaB2BPolicyGate(CONFIG).assertSendAllowed({
    researchId: 'research-1',
    targetCountry,
    recipient: recipient(overrides),
  });
}

describe('Lithuania B2B sending policy', () => {
  it('is versioned, configured only with a valid owner document and identifies the sender', () => {
    const policy = new LithuaniaB2BPolicyGate(CONFIG);

    expect(policy.isConfigured()).toBe(true);
    expect(policy.version()).toBe('lt-b2b-v1');
    expect(
      policy.assertLaunchAllowed({
        researchId: 'research-1',
        targetCountry: 'Lithuania',
        coverageAcknowledged: true,
      }),
    ).toEqual({ allowed: true });
    expect(
      policy.assertLaunchAllowed({
        researchId: 'research-1',
        targetCountry: 'Germany',
        coverageAcknowledged: true,
      }),
    ).toMatchObject({ allowed: false, code: 'JURISDICTION_UNSUPPORTED' });
    expect(
      policy.assertLaunchAllowed({
        researchId: 'research-1',
        targetCountry: 'Lithuania',
        coverageAcknowledged: false,
      }),
    ).toMatchObject({ allowed: false, code: 'COVERAGE_NOT_ACKNOWLEDGED' });

    const footer = policy.messageFooter();

    expect(footer).toContain('Synthetic Trading UAB');
    expect(footer).toContain('Synthetic address, Vilnius, Lithuania');
    expect(footer).toContain('123456789');
    expect(footer).toContain('https://example.test/privacy');
    expect(footer).toContain('privacy@example.test');
    expect(footer).toContain('BDAR 6 straipsnio 1 dalies f punktas');
    expect(footer).toContain('atsisakau');
    expect(footer).toContain('nemokamas');
  });

  it('allows only accepted role-based Lithuanian legal-entity company mailboxes', () => {
    for (const legalName of [
      'UAB Alpha Sauna',
      'AB Alpha',
      'Alpha, MB',
      'UŽDAROJI AKCINĖ BENDROVĖ ALPHA',
      'Akcinė bendrovė Alpha',
    ]) {
      expect(decision({ legalName })).toEqual({ allowed: true });
    }

    for (const selectionReason of ['SALES_DEPARTMENT', 'GENERAL_MAILBOX'] as const) {
      expect(decision({ selectionReason })).toEqual({ allowed: true });
    }
  });

  it('skips unsupported or unverifiable recipient categories', () => {
    expect(decision({ selectionReason: 'INDIVIDUAL_CONTACT' })).toMatchObject({
      allowed: false,
      code: 'RECIPIENT_CATEGORY_UNSUPPORTED',
    });
    expect(decision({ qualificationDecision: 'EXCLUDED' })).toMatchObject({
      allowed: false,
      code: 'QUALIFICATION_NOT_ACCEPTED',
    });
    expect(decision({ qualificationDecision: null })).toMatchObject({
      allowed: false,
      code: 'QUALIFICATION_NOT_ACCEPTED',
    });
    expect(decision({ country: 'Germany' })).toMatchObject({
      allowed: false,
      code: 'RECIPIENT_COUNTRY_UNSUPPORTED',
    });
    expect(decision({ country: null })).toMatchObject({
      allowed: false,
      code: 'RECIPIENT_COUNTRY_UNSUPPORTED',
    });
    expect(decision({}, 'Germany')).toMatchObject({
      allowed: false,
      code: 'JURISDICTION_UNSUPPORTED',
    });
  });

  it('does not treat a brand-only or natural-person name as a legal entity', () => {
    for (const legalName of [null, '', 'Alpha Sauna', 'Individuali įmonė Alpha']) {
      expect(decision({ legalName })).toMatchObject({
        allowed: false,
        code: 'LEGAL_ENTITY_EVIDENCE_MISSING',
      });
    }
  });

  it('requires the primary email to be owned by the company domain', () => {
    for (const primaryEmail of [
      'synthetic.alpha@gmail.com',
      'sales@another-company.lt',
      'contact@info.com',
      'sales@%61lpha-sauna.lt',
    ]) {
      expect(decision({ primaryEmail })).toMatchObject({
        allowed: false,
        code: 'COMPANY_EMAIL_OWNERSHIP_UNVERIFIED',
      });
    }

    expect(decision({ primaryEmail: 'sales@mail.alpha-sauna.lt' })).toEqual({
      allowed: true,
    });
  });

  it('fails closed without a policy document and parses only complete owner input', () => {
    const unconfigured = new LithuaniaB2BPolicyGate(null);

    expect(unconfigured.isConfigured()).toBe(false);
    expect(unconfigured.messageFooter()).toBeNull();
    expect(
      unconfigured.assertSendAllowed({
        researchId: 'research-1',
        targetCountry: 'Lithuania',
        recipient: recipient(),
      }),
    ).toMatchObject({ allowed: false, code: 'POLICY_NOT_CONFIGURED' });

    expect(parseLithuaniaB2BPolicyConfig(CONFIG)).toEqual(CONFIG);
    expect(
      parseLithuaniaB2BPolicyConfig({
        ...CONFIG,
        controller: { ...CONFIG.controller, privacyNoticeUrl: 'http://example.test' },
      }),
    ).toBeNull();
    expect(
      parseLithuaniaB2BPolicyConfig({
        ...CONFIG,
        controller: { ...CONFIG.controller, legalName: '' },
      }),
    ).toBeNull();
    expect(
      parseLithuaniaB2BPolicyConfig({
        ...CONFIG,
        language: 'en-US',
      }),
    ).toBeNull();
  });

  it('loads the policy only from a valid environment document', () => {
    expect(loadLithuaniaB2BPolicyConfig({})).toBeNull();
    expect(
      loadLithuaniaB2BPolicyConfig({ [LITHUANIA_B2B_POLICY_ENV]: 'not-json' }),
    ).toBeNull();
    expect(
      loadLithuaniaB2BPolicyConfig({
        [LITHUANIA_B2B_POLICY_ENV]: JSON.stringify(CONFIG),
      }),
    ).toEqual(CONFIG);
  });

  it('recognizes the supported Lithuanian country spellings only', () => {
    for (const value of ['Lithuania', 'lietuva', 'LT', 'ltu']) {
      expect(isLithuania(value)).toBe(true);
    }

    for (const value of [null, '', 'Germany', 'Latvia']) {
      expect(isLithuania(value)).toBe(false);
    }
  });
});
