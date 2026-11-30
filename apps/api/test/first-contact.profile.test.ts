import { describe, expect, it } from 'vitest';

import {
  parseRecipientProfile,
  parseRecipientProfiles,
  profileAssociation,
} from '../src/modules/first-contact/first-contact.profile.js';

const PROFILE = {
  domain: 'alpha-sauna.lt',
  company: {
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
    ],
  },
};

describe('Stage 04 profile evidence', () => {
  it('parses the persisted company profile fields without inventing values', () => {
    expect(parseRecipientProfile(PROFILE)).toEqual({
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
      ],
    });
  });

  it('rejects malformed or incomplete profiles', () => {
    expect(parseRecipientProfile(null)).toBeNull();
    expect(parseRecipientProfile({ domain: '' })).toBeNull();
    expect(parseRecipientProfile({ domain: 'alpha.lt' })).toBeNull();
    expect(parseRecipientProfile({ domain: 'alpha.lt', company: [] })).toBeNull();
    expect(
      parseRecipientProfiles({ companies: [PROFILE, null, {}] }),
    ).toHaveLength(3);
    expect(parseRecipientProfiles({ companies: 'not-an-array' })).toEqual([]);
  });

  it('validates the Stage 04 / Stage 05 / recipient association', () => {
    expect(
      profileAssociation({
        profileDomain: 'WWW.Alpha-Sauna.LT',
        recipientDomain: 'alpha-sauna.lt',
        qualificationDomain: 'alpha-sauna.lt',
      }),
    ).toBe('MATCHED');
    expect(
      profileAssociation({
        profileDomain: null,
        recipientDomain: 'alpha-sauna.lt',
        qualificationDomain: 'alpha-sauna.lt',
      }),
    ).toBe('MISSING');
    expect(
      profileAssociation({
        profileDomain: 'alpha-sauna.lt',
        recipientDomain: 'alpha-sauna.lt',
        qualificationDomain: 'beta.test',
      }),
    ).toBe('MISMATCH');
    expect(
      profileAssociation({
        profileDomain: 'beta.test',
        recipientDomain: 'alpha-sauna.lt',
        qualificationDomain: 'alpha-sauna.lt',
      }),
    ).toBe('MISMATCH');
  });
});
