import { describe, expect, it } from 'vitest';

import {
  applyContactAttribution,
  normalisePublishedEmail,
} from '../../src/modules/lead-qualification/contact-discovery/contact-attribution.js';
import type {
  ClassifiedEmail,
  ContactDiscoveryCompanyResult,
  ContactSource,
} from '../../src/modules/lead-qualification/contact-discovery/contact-discovery-pipeline.types.js';
import type {
  SiteIdentity,
  SourceCompany,
} from '../../src/modules/lead-qualification/lead-qualification.types.js';

function company(overrides: Partial<SourceCompany> = {}): SourceCompany {
  return {
    sourceIndex: 0,
    key: 'alpha.example',
    domain: 'alpha.example',
    registrableDomain: 'alpha.example',
    name: 'Alpha Example',
    legalName: null,
    code: null,
    vat: null,
    address: null,
    city: null,
    country: null,
    emails: [],
    phones: [],
    sources: [],
    offers: [],
    profileHash: 'hash',
    proposedRelevance: 'PRODUCT_CATEGORY',
    websiteUrl: null,
    ...overrides,
  };
}

function email(
  value: string,
  sourceUrl: string,
  context: string,
): ClassifiedEmail {
  return {
    value,
    ownership: 'uncertain',
    employeeName: null,
    employeePosition: null,
    employeeAssociation: 'unknown',
    sources: [
      {
        origin: 'homepage',
        method: 'visible_text',
        sourceUrl,
        evidence: { quote: value, context },
      },
    ],
  };
}

function result(
  emails: ClassifiedEmail[],
  domain = 'alpha.example',
): ContactDiscoveryCompanyResult {
  return {
    domain,
    companyName: 'Alpha Example',
    targetCountry: 'Latvia',
    targetCountryCode: 'LV',
    retained: false,
    exclusionReason: null,
    emails,
    usableEmails: [],
    partnerEmails: [],
    uncertainEmails: [],
    phones: [],
    addresses: [],
    registrationIdentifiers: [],
    removedContacts: [],
    targetAddressEvidence: false,
    targetTelephoneEvidence: false,
    foreignTelephoneEvidence: false,
    diagnostics: {
      homepage: { url: null, status: null, candidates: [], error: null },
      contactPages: [],
      exa: null,
      fetches: 0,
      searches: 0,
    },
  };
}

function attribute(
  value: string,
  sourceUrl: string,
  context: string,
  siteIdentity: SiteIdentity = 'official',
  overrides: Partial<SourceCompany> = {},
) {
  const target = result([email(value, sourceUrl, context)]);
  const stats = applyContactAttribution(
    target,
    company(overrides),
    siteIdentity,
  );
  return { target, stats, entry: target.emails[0]! };
}

describe('SDR-017 evidence-based contact attribution', () => {
  it('keeps a company-domain address as usable HIGH', () => {
    const { entry, target } = attribute(
      'info@alpha.example',
      'https://alpha.example/kontakt',
      'Alpha Example email info@alpha.example',
    );

    expect(entry.attribution).toBe('company');
    expect(entry.confidence).toBe('high');
    expect(entry.ownership).toBe('usable');
    expect(target.usableEmails).toHaveLength(1);
  });

  it('attributes a catalogue operator address to the page operator', () => {
    const { entry, target } = attribute(
      'info@catalog.example',
      'https://catalog.example/company/alpha',
      'Alpha Example listing',
      'third-party-profile',
      { domain: '', registrableDomain: null, websiteUrl: null },
    );

    expect(entry.attribution).toBe('page-operator');
    expect(entry.confidence).toBe('high');
    expect(entry.ownership).not.toBe('usable');
    expect(target.usableEmails).toEqual([]);
  });

  it('attributes another company address on a dealer page to that company', () => {
    const { entry } = attribute(
      'sales@beta.example',
      'https://alpha.example/kontaktai',
      'Beta UAB sales@beta.example',
    );

    expect(entry.attribution).toBe('other-company');
    expect(entry.ownership).not.toBe('usable');
  });

  it('keeps a free-mail address on a catalogue card MEDIUM, never sendable', () => {
    const { entry, target } = attribute(
      'acme@gmail.com',
      'https://catalog.example/company/acme',
      'Acme Example email acme@gmail.com',
      'third-party-profile',
      {
        domain: '',
        registrableDomain: null,
        websiteUrl: null,
        name: 'Acme Example',
      },
    );

    expect(entry.attribution).toBe('company');
    expect(entry.confidence).toBe('medium');
    expect(entry.ownership).toBe('uncertain');
    expect(target.usableEmails).toEqual([]);
  });

  it('rejects an abuse mailbox even when the domain is the company domain', () => {
    const { entry, stats, target } = attribute(
      'abuse@alpha.example',
      'https://alpha.example/',
      'Alpha Example',
    );

    expect(entry.attribution).toBe('company');
    expect(entry.suitable).toBe(false);
    expect(entry.ownership).not.toBe('usable');
    expect(stats.rejectedUnsuitable).toBe(1);
    expect(target.usableEmails).toEqual([]);
  });

  it('normalises a percent-encoded address once and merges duplicates', () => {
    const target = result([
      email('%20info@alpha.example', 'https://alpha.example/', 'Alpha'),
      email('info@alpha.example', 'https://alpha.example/kontakt', 'Alpha'),
    ]);
    applyContactAttribution(target, company(), 'official');

    expect(target.emails.map((entry) => entry.value)).toEqual([
      'info@alpha.example',
    ]);
    expect(target.usableEmails).toHaveLength(1);
    expect(normalisePublishedEmail('%20info@alpha.example')).toBe(
      'info@alpha.example',
    );
  });

  it('rejects a truncated role mailbox instead of correcting it', () => {
    const target = result([
      email('nfo@alpha.example', 'https://alpha.example/', 'Alpha Example'),
    ]);
    const stats = applyContactAttribution(target, company(), 'official');

    expect(target.emails[0]?.suitable).toBe(false);
    expect(target.emails[0]?.ownership).not.toBe('usable');
    expect(target.emails[0]?.value).toBe('nfo@alpha.example');
    expect(stats.rejectedUnsuitable).toBe(1);
  });

  it('treats a group-domain address with the brand in the local part as MEDIUM', () => {
    const { entry } = attribute(
      'acmegroup@holdings.example',
      'https://acme.example/',
      'Acme Group',
      'official',
      {
        domain: 'acme.example',
        registrableDomain: 'acme.example',
        name: 'Acme Group',
      },
    );

    expect(entry.attribution).toBe('company');
    expect(entry.confidence).toBe('medium');
    expect(entry.ownership).toBe('uncertain');
  });
});
