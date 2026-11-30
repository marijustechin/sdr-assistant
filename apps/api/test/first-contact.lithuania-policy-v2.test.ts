import { describe, expect, it } from 'vitest';

import type { LithuaniaB2BPolicyConfig } from '../src/modules/first-contact/lithuania-b2b.policy.js';
import {
  LithuaniaB2BPolicyV2Gate,
  LITHUANIA_B2B_V2_POLICY_VERSION,
} from '../src/modules/first-contact/lithuania-b2b.policy.v2.js';
import type {
  RecipientPolicyEvidence,
  RecipientProfileEvidence,
} from '../src/modules/first-contact/first-contact.types.js';

const CONFIG: LithuaniaB2BPolicyConfig = {
  approval: {
    approvedAt: '2026-11-29T00:00:00.000Z',
    approvedBy: 'Synthetic owner',
    reference: 'SDR-012.6 synthetic policy approval',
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

function profile(
  overrides: Partial<RecipientProfileEvidence> = {},
): RecipientProfileEvidence {
  return {
    domain: 'alpha-sauna.lt',
    legalName: 'UAB Alpha Sauna',
    code: '123456789',
    vat: 'LT123456789012',
    address: 'Vilniaus g. 1',
    city: 'Vilnius',
    country: 'Lietuva',
    emails: [
      {
        value: 'info@alpha-sauna.lt',
        label: 'general',
        sourceUrl: 'https://alpha-sauna.lt/kontaktai',
      },
      {
        value: 'sales@alpha-sauna.lt',
        label: 'sales',
        sourceUrl: 'https://alpha-sauna.lt/kontaktai',
      },
    ],
    ...overrides,
  };
}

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
    legalName: 'UAB Alpha Sauna',
    country: 'Lithuania',
    qualificationDecision: 'ACCEPTED',
    profileAssociation: 'MATCHED',
    profile: profile(),
    ...overrides,
  };
}

function evaluation(
  overrides: Partial<RecipientPolicyEvidence> = {},
  targetCountry = 'Lithuania',
) {
  return new LithuaniaB2BPolicyV2Gate(CONFIG).evaluate(
    targetCountry,
    evidence(overrides),
  );
}

describe('Lithuania B2B policy v2', () => {
  it('is versioned, inactive unless constructed with an approval document, and reuses the sender footer', () => {
    const inactive = new LithuaniaB2BPolicyV2Gate(null);
    const active = new LithuaniaB2BPolicyV2Gate(CONFIG);

    expect(active.version()).toBe(LITHUANIA_B2B_V2_POLICY_VERSION);
    expect(active.isConfigured()).toBe(true);
    expect(active.messageFooter()).toContain('Synthetic Trading UAB');
    expect(inactive.isConfigured()).toBe(false);
    expect(
      inactive.evaluate('Lithuania', evidence()),
    ).toMatchObject({
      allowed: false,
      tier: 'INSUFFICIENT_EVIDENCE',
      code: 'POLICY_NOT_CONFIGURED',
    });
  });

  it('allows explicit Lithuanian legal-entity evidence with a role mailbox', () => {
    expect(evaluation()).toMatchObject({
      allowed: true,
      tier: 'EXPLICIT_LT',
      code: 'ALLOWED_EXPLICIT_LT',
      selectedEmail: 'sales@alpha-sauna.lt',
    });
  });

  it('allows IĮ as a Lithuanian legal person when the other evidence is sound', () => {
    const result = evaluation({
      legalName: 'O. Andriuškienės IĮ „Vinita plius“',
      profile: profile({ legalName: 'O. Andriuškienės IĮ „Vinita plius“' }),
      queuePrimaryEmail: 'info@alpha-sauna.lt',
      primaryEmail: 'info@alpha-sauna.lt',
    });

    expect(result).toMatchObject({
      allowed: true,
      tier: 'EXPLICIT_LT',
    });
  });

  it('corroborates a missing country only with registration, address and Lithuanian domain evidence', () => {
    const corroborated = evaluation({
      country: null,
      profile: profile({ country: null }),
    });

    expect(corroborated).toMatchObject({
      allowed: true,
      tier: 'CORROBORATED_LT',
      code: 'ALLOWED_CORROBORATED_LT',
    });

    expect(
      evaluation({
        country: null,
        profile: profile({ country: null, code: null, vat: null }),
      }),
    ).toMatchObject({
      allowed: false,
      tier: 'INSUFFICIENT_EVIDENCE',
      code: 'MISSING_COUNTRY_EVIDENCE',
    });

    expect(
      evaluation({
        country: null,
        profile: profile({ country: null, address: null, city: null }),
      }),
    ).toMatchObject({
      allowed: false,
      tier: 'INSUFFICIENT_EVIDENCE',
      code: 'MISSING_COUNTRY_EVIDENCE',
    });
  });

  it('does not accept a Lithuanian domain or phone-like evidence alone', () => {
    expect(
      evaluation({
        country: null,
        profile: profile({
          country: null,
          code: null,
          vat: null,
          address: null,
          city: null,
        }),
      }),
    ).toMatchObject({
      allowed: false,
      code: 'MISSING_COUNTRY_EVIDENCE',
    });
  });

  it('classifies foreign and contradictory evidence separately', () => {
    expect(
      evaluation({
        country: 'Latvia',
        profile: profile({ country: 'Latvia' }),
      }),
    ).toMatchObject({
      allowed: false,
      tier: 'FOREIGN_OR_CONTRADICTORY',
      code: 'FOREIGN_OR_CONTRADICTORY_COUNTRY',
    });

    expect(
      evaluation({
        legalName: 'SIA Priežavoti',
        profile: profile({
          legalName: 'SIA Priežavoti',
          country: null,
          domain: 'priezavoti.lv',
        }),
        domain: 'priezavoti.lv',
        queuePrimaryEmail: 'veikals@priezavoti.lv',
        primaryEmail: 'veikals@priezavoti.lv',
        country: null,
        profileAssociation: 'MATCHED',
      }),
    ).toMatchObject({
      allowed: false,
      tier: 'FOREIGN_OR_CONTRADICTORY',
      code: 'FOREIGN_LEGAL_FORM',
    });

    expect(
      evaluation({
        legalName: 'UAB Different Name',
        profile: profile({ legalName: 'UAB Alpha Sauna' }),
      }),
    ).toMatchObject({
      allowed: false,
      tier: 'FOREIGN_OR_CONTRADICTORY',
      code: 'LEGAL_NAME_CONTRADICTION',
    });

    expect(
      evaluation({ profileAssociation: 'MISMATCH' }),
    ).toMatchObject({
      allowed: false,
      tier: 'FOREIGN_OR_CONTRADICTORY',
      code: 'PROFILE_ASSOCIATION_MISMATCH',
    });

    expect(evaluation({ profileAssociation: 'MISSING' })).toMatchObject({
      allowed: false,
      tier: 'INSUFFICIENT_EVIDENCE',
      code: 'PROFILE_EVIDENCE_MISSING',
    });
  });

  it('normalizes an encoded queue address and keeps a company-owned role mailbox', () => {
    const result = evaluation({
      domain: 'presteja.lt',
      queuePrimaryEmail:
        '%69%6e%66%6f@%70%72%65%73%74%65%6a%61.%6c%74',
      primaryEmail: '%69%6e%66%6f@%70%72%65%73%74%65%6a%61.%6c%74',
      legalName: 'UAB Prestėja',
      profile: profile({
        domain: 'presteja.lt',
        legalName: 'UAB Prestėja',
        emails: [],
      }),
    });

    expect(result).toMatchObject({
      allowed: true,
      tier: 'EXPLICIT_LT',
      selectedEmail: 'info@presteja.lt',
      selectedEmailReason: 'NORMALIZED',
    });

    expect(
      new LithuaniaB2BPolicyV2Gate(CONFIG).assertSendAllowed({
        researchId: 'research-1',
        targetCountry: 'Lithuania',
        recipient: evidence({
          domain: 'presteja.lt',
          queuePrimaryEmail:
            '%69%6e%66%6f@%70%72%65%73%74%65%6a%61.%6c%74',
          primaryEmail:
            '%69%6e%66%6f@%70%72%65%73%74%65%6a%61.%6c%74',
          legalName: 'UAB Prestėja',
          profile: profile({
            domain: 'presteja.lt',
            legalName: 'UAB Prestėja',
            emails: [],
          }),
        }),
      }),
    ).toEqual({ allowed: true, recipientEmail: 'info@presteja.lt' });
  });

  it('uses a profile-owned alternative when the queue selected a public address', () => {
    const result = evaluation({
      domain: 'api.termo-mediena.lt',
      queuePrimaryEmail: 'contact@info.com',
      primaryEmail: 'contact@info.com',
      legalName: 'UAB “DONTEKS”',
      profile: profile({
        domain: 'api.termo-mediena.lt',
        legalName: 'UAB “DONTEKS”',
        emails: [
          {
            value: 'info@termo-mediena.lt',
            label: 'general',
            sourceUrl: 'https://termo-mediena.lt/kontaktai',
          },
        ],
      }),
    });

    expect(result).toMatchObject({
      allowed: true,
      tier: 'EXPLICIT_LT',
      selectedEmail: 'info@termo-mediena.lt',
      selectedEmailReason: 'PROFILE_OWNED_ALTERNATIVE',
    });
  });

  it('accepts a profile-listed cross-domain primary and rejects unlisted public mailboxes', () => {
    expect(
      evaluation({
        domain: 'elodenamediena.lt',
        queuePrimaryEmail: 'info@elodena.lt',
        primaryEmail: 'info@elodena.lt',
        legalName: 'UAB ELODENA',
        profile: profile({
          domain: 'elodenamediena.lt',
          legalName: 'UAB ELODENA',
          emails: [
            {
              value: 'info@elodena.lt',
              label: 'general',
              sourceUrl: 'https://elodena.lt/kontaktai',
            },
          ],
        }),
      }),
    ).toMatchObject({
      allowed: true,
      selectedEmail: 'info@elodena.lt',
      selectedEmailReason: 'PROFILE_LISTED_CROSS_DOMAIN',
    });

    expect(
      evaluation({
        domain: 'medienosnamai.lt',
        queuePrimaryEmail: 'synthetic.public@gmail.com',
        primaryEmail: 'synthetic.public@gmail.com',
        legalName: 'UAB Medienos prekybos namai',
        profile: profile({
          domain: 'medienosnamai.lt',
          legalName: 'UAB Medienos prekybos namai',
          emails: [
            {
              value: 'synthetic.public@gmail.com',
              label: 'general',
              sourceUrl: 'https://medienosnamai.lt/kontaktai',
            },
          ],
        }),
      }),
    ).toMatchObject({
      allowed: false,
      code: 'COMPANY_EMAIL_OWNERSHIP_UNVERIFIED',
    });
  });

  it('recognizes a role-like eprekyba mailbox instead of rejecting it as individual', () => {
    expect(
      evaluation({
        domain: 'lankava.lt',
        queuePrimaryEmail: 'eprekyba@lankava.lt',
        primaryEmail: 'eprekyba@lankava.lt',
        selectionReason: 'INDIVIDUAL_CONTACT',
        legalName: 'UAB „LANKAVA“',
        profile: profile({
          domain: 'lankava.lt',
          legalName: 'UAB „LANKAVA“',
          emails: [
            {
              value: 'eprekyba@lankava.lt',
              label: 'general',
              sourceUrl: 'https://lankava.lt/kontaktai',
            },
          ],
        }),
      }),
    ).toMatchObject({ allowed: true });

    expect(
      evaluation({
        domain: 'mobililentpjuve.lt',
        queuePrimaryEmail: 'marius@mobililentpjuve.lt',
        primaryEmail: 'marius@mobililentpjuve.lt',
        selectionReason: 'INDIVIDUAL_CONTACT',
        legalName: 'UAB Mobili lentpjūvė',
        profile: profile({
          domain: 'mobililentpjuve.lt',
          legalName: 'UAB Mobili lentpjūvė',
          emails: [
            {
              value: 'marius@mobililentpjuve.lt',
              label: 'general',
              sourceUrl: 'https://mobililentpjuve.lt/kontaktai',
            },
          ],
        }),
      }),
    ).toMatchObject({
      allowed: false,
      code: 'RECIPIENT_CATEGORY_UNSUPPORTED',
    });
  });
});
