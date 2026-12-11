import { describe, expect, it } from 'vitest';

import type { SafeHttpClient } from '../../src/modules/lead-qualification/lead-qualification.http.js';
import {
  ExaWebsiteResolver,
  normaliseWebsite,
} from '../../src/modules/lead-qualification/contact-discovery/contact-discovery.website.js';

function client(status: number, body: string): SafeHttpClient {
  return {
    request: async (url: string) => ({ status, body, url }),
  } as unknown as SafeHttpClient;
}

describe('SDR-016 website normalisation and resolution', () => {
  it('keeps a market-specific path', () => {
    expect(normaliseWebsite('pirtims.lt/lv')).toEqual({
      domain: 'pirtims.lt',
      url: 'https://pirtims.lt/lv',
    });
    expect(normaliseWebsite('https://thermory.com/lt/')).toEqual({
      domain: 'thermory.com',
      url: 'https://thermory.com/lt/',
    });
  });

  it('removes model annotations', () => {
    expect(normaliseWebsite('woodland.lt (listed)')).toEqual({
      domain: 'woodland.lt',
      url: null,
    });
    expect(normaliseWebsite('almeks.lt (listed; not verified live)')).toEqual({
      domain: 'almeks.lt',
      url: null,
    });
  });

  it('uses the first valid domain from a comma-separated cell', () => {
    expect(normaliseWebsite('mdsterasos.lt, deckpro.eu')).toEqual({
      domain: 'mdsterasos.lt',
      url: null,
    });
  });

  it('rejects empty and placeholder values', () => {
    expect(normaliseWebsite(null)).toEqual({ domain: null, url: null });
    expect(normaliseWebsite('—')).toEqual({ domain: null, url: null });
    expect(normaliseWebsite('no site')).toEqual({ domain: null, url: null });
    expect(normaliseWebsite('someone@example.com')).toEqual({
      domain: null,
      url: null,
    });
  });

  it('accepts a declared site as official only when the page identifies the company', async () => {
    const resolver = new ExaWebsiteResolver(
      async () => [],
      client(200, '<h1>Alpha SIA</h1><p>Wooden cladding.</p>'),
    );

    await expect(
      resolver.resolve({
        name: 'Alpha SIA',
        country: 'Latvia',
        targetCountry: 'Latvia',
        website: 'https://alpha.lv/',
        evidenceUrls: [],
      }),
    ).resolves.toMatchObject({
      identity: 'official',
      officialDomain: 'alpha.lv',
    });
  });

  it('treats a catalogue URL as a third-party profile, not an official site', async () => {
    const resolver = new ExaWebsiteResolver(
      async () => [],
      client(200, '<h1>Alpha SIA</h1><p>Wooden cladding.</p>'),
    );

    await expect(
      resolver.resolve({
        name: 'Alpha SIA',
        country: 'Latvia',
        targetCountry: 'Latvia',
        website: 'https://zl.lv/imone/alpha-sia',
        evidenceUrls: [],
      }),
    ).resolves.toMatchObject({
      identity: 'third-party-profile',
      officialDomain: null,
    });
  });

  it('does not accept a page that belongs to another company', async () => {
    const resolver = new ExaWebsiteResolver(
      async () => [],
      client(200, '<h1>Completely Different SIA</h1>'),
    );

    await expect(
      resolver.resolve({
        name: 'Alpha SIA',
        country: 'Latvia',
        targetCountry: 'Latvia',
        website: 'https://unrelated.lv/',
        evidenceUrls: [],
      }),
    ).resolves.toMatchObject({
      identity: 'mismatch',
      officialDomain: null,
    });
  });

  it('rejects a declared page whose title belongs to another organisation', async () => {
    const resolver = new ExaWebsiteResolver(
      async () => [],
      client(
        200,
        '<title>CertBody certification</title><p>Zeta products and certificates.</p>',
      ),
    );

    await expect(
      resolver.resolve({
        name: 'Zeta',
        country: 'Latvia',
        targetCountry: 'Latvia',
        website: 'https://certbody.example/',
        evidenceUrls: [],
      }),
    ).resolves.toMatchObject({
      identity: 'third-party-profile',
      officialDomain: null,
    });
  });

  it('uses an Exa result when no website was supplied', async () => {
    const resolver = new ExaWebsiteResolver(
      async () => [{ url: 'https://alpha.lv/about' }],
      client(200, '<h1>Alpha SIA</h1><p>Wooden cladding.</p>'),
    );

    await expect(
      resolver.resolve({
        name: 'Alpha SIA',
        country: 'Latvia',
        targetCountry: 'Latvia',
        website: null,
        evidenceUrls: [],
      }),
    ).resolves.toMatchObject({
      identity: 'official',
      officialDomain: 'alpha.lv',
    });
  });
});
