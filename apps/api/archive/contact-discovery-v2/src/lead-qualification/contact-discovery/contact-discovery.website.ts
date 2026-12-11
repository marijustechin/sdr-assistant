import { SafeHttpClient } from '../lead-qualification.http.js';
import type { SiteIdentity, SourceCompany } from '../lead-qualification.types.js';
import { verifyPageIdentity } from './contact-discovery-pipeline.js';

/**
 * Normalises a Research V2 `website` cell into a domain and, when present, a
 * market-specific URL. The model sometimes annotates a value (`(listed)`,
 * `(reported)`, `not verified live`) or lists several domains separated by
 * commas; only the first valid candidate is used.
 */
const ANNOTATION =
  /\s*\((?:listed|reported|not verified live|unverified)[^)]*\)\s*/gi;

export type NormalisedWebsite = {
  domain: string | null;
  /** Full URL with a path or query; null for a bare domain. */
  url: string | null;
};

const EMPTY_WEBSITE: NormalisedWebsite = { domain: null, url: null };

function candidateHost(value: string): { domain: string; url: URL } | null {
  const trimmed = value.trim().replace(/^[("'`<\[]+|[)"'`>\]]+$/g, '');
  if (trimmed.length === 0) return null;
  if (trimmed.includes('@')) return null;

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  const host = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');

  if (host.length === 0 || host.includes(' ') || !host.includes('.')) {
    return null;
  }
  if (url.username.length > 0 || url.password.length > 0) return null;

  return { domain: host.replace(/^www\./, ''), url };
}

export function normaliseWebsite(
  value: string | null | undefined,
): NormalisedWebsite {
  if (typeof value !== 'string') return EMPTY_WEBSITE;

  const cleaned = value.replace(ANNOTATION, ' ').replace(/[;,]/g, ' ');
  const tokens = cleaned
    .split(/\s+/)
    .map((token) => token.replace(/[.,;:]+$/g, ''))
    .filter((token) => token.length > 0);

  for (const token of tokens) {
    const candidate = candidateHost(token);

    if (candidate === null) continue;

    const path = candidate.url.pathname;
    const hasPath = path !== '' && path !== '/';
    const hasQuery = candidate.url.search !== '';

    return {
      domain: candidate.domain,
      url:
        hasPath || hasQuery
          ? `${candidate.url.protocol}//${candidate.url.host}${candidate.url.pathname}${candidate.url.search}`
          : null,
    };
  }

  return EMPTY_WEBSITE;
}

export type WebsiteResolution = {
  identity: SiteIdentity;
  /** Set only when the official site is established. */
  officialDomain: string | null;
  officialUrl: string | null;
  /** Pages that can be used as contact evidence, official or third-party. */
  sourceUrls: string[];
  /** HTTP attempts made while resolving the identity. */
  fetches: number;
  /** Search-provider queries made while resolving the identity. */
  queries: number;
};

export interface WebsiteResolver {
  resolve(input: {
    name: string;
    country: string | null;
    targetCountry: string;
    website: string | null;
    evidenceUrls: readonly string[];
  }): Promise<WebsiteResolution>;
}

export type WebsiteSearch = (
  query: string,
  results: number,
  country: string,
) => Promise<Array<{ url: string }>>;

function identityProbe(name: string, domain: string): SourceCompany {
  return {
    sourceIndex: 0,
    key: domain,
    domain,
    registrableDomain: domain,
    name,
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
    profileHash: '',
  };
}

function hostOf(value: string): string | null {
  try {
    return new URL(
      /^https?:\/\//i.test(value) ? value : `https://${value}`,
    ).hostname
      .toLowerCase()
      .replace(/^www\./, '');
  } catch {
    return null;
  }
}

function titleOf(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const og = html.match(
    /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i,
  );

  return [match?.[1] ?? '', og?.[1] ?? ''].join(' ').replace(/\s+/g, ' ').trim();
}

function directorySignals(url: string, html: string): string[] {
  const signals: string[] = [];
  const path = (() => {
    try {
      return new URL(url).pathname.toLowerCase();
    } catch {
      return '';
    }
  })();

  if (/(?:katalog|catalog|imone|imones|company|companies|firm|paieska|search|skelbim|listing|directory|marketplace|b2b)/.test(path)) {
    signals.push('path');
  }

  const title = titleOf(html).toLowerCase();
  if (/(?:katalog|catalog|directory|companies|firms|imones|uznemumi|paieska|search results|skelbimai|marketplace)/.test(title)) {
    signals.push('title');
  }

  const organizationCount = (
    html.match(/"@type"\s*:\s*"(?:Organization|LocalBusiness)"/gi) ?? []
  ).length;
  if (organizationCount > 3) signals.push('multiple-organizations');

  if (/(?:visos imones|imoniu katalogas|company directory|firm list|paieskos rezultatai)/i.test(html)) {
    signals.push('directory-text');
  }

  return signals;
}

function foldName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function hostMatchesName(host: string, name: string): boolean {
  const label = host.split('.').slice(0, -1).join('');
  const compact = foldName(name);

  if (label.length < 4 || compact.length < 4) return false;

  return label.includes(compact) || compact.includes(label);
}

function classifyPage(input: {
  url: string;
  html: string;
  name: string;
  declaredHost: string | null;
}): { identity: SiteIdentity; host: string } {
  const host = hostOf(input.url);
  const signals = directorySignals(input.url, input.html);

  if (host === null || signals.length > 0) {
    return { identity: 'third-party-profile', host: host ?? '' };
  }

  const probe = identityProbe(input.name, host);
  const identityVerified = verifyPageIdentity(probe, input.html);

  if (!identityVerified) {
    return { identity: 'unresolved', host };
  }

  if (input.declaredHost !== null) {
    if (host !== input.declaredHost) {
      return { identity: 'third-party-profile', host };
    }

    const title = foldName(titleOf(input.html));
    const name = foldName(input.name);
    const titleMatches = name.length >= 4 && title.includes(name);
    const hostMatches = hostMatchesName(host, input.name);

    // The declared URL is a starting signal, not automatic confirmation: the
    // page title or host must identify the company itself, not merely mention it.
    return {
      identity: titleMatches || hostMatches ? 'official' : 'third-party-profile',
      host,
    };
  }

  // Without a declared URL the host itself must look like the company. A page
  // that merely mentions the company (a catalogue, partner or group profile) is
  // not accepted as the official site.
  return {
    identity: hostMatchesName(host, input.name)
      ? 'official'
      : 'third-party-profile',
    host,
  };
}

/**
 * Resolves the official website and the pages that can serve as contact
 * evidence. The Research URL is only a starting signal: a directory or a group
 * profile is not accepted as the official site, and a page that does not
 * identify the company is not used as its evidence.
 */
export class ExaWebsiteResolver implements WebsiteResolver {
  constructor(
    private readonly search: WebsiteSearch,
    private readonly client: SafeHttpClient,
    private readonly maxFetches = 4,
  ) {}

  async resolve(input: {
    name: string;
    country: string | null;
    targetCountry: string;
    website: string | null;
    evidenceUrls: readonly string[];
  }): Promise<WebsiteResolution> {
    const name = input.name.trim();
    const declaredHost = input.website === null ? null : hostOf(input.website);
    const candidates: string[] = [];
    const seen = new Set<string>();

    const add = (value: string | null | undefined): void => {
      if (typeof value !== 'string') return;
      const trimmed = value.trim();
      if (!/^https?:\/\//i.test(trimmed) || seen.has(trimmed)) return;
      seen.add(trimmed);
      candidates.push(trimmed);
    };

    add(input.website);
    for (const url of input.evidenceUrls) add(url);

    let official: { domain: string; url: string } | null = null;
    let thirdParty: string[] = [];
    let mismatch = false;
    let fetches = 0;
    let queries = 0;

    const searchAndAdd = async (): Promise<void> => {
      try {
        queries += 1;
        const query = [name, input.targetCountry.trim()]
          .filter((part) => part.length > 0)
          .join(' ');
        const results = await this.search(query, 5, input.targetCountry);
        for (const result of results) add(result.url);
      } catch {
        // A search outage leaves the Research evidence as the only source.
      }
    };

    // The first pass uses the declared URL and the Research evidence pages.
    if (candidates.length === 0 || declaredHost === null) {
      await searchAndAdd();
    }

    const firstPass = [...candidates];

    for (const url of firstPass) {
      if (fetches >= this.maxFetches) break;
      fetches += 1;

      try {
        const response = await this.client.request(url);
        if (response.status < 200 || response.status >= 300) continue;

        const classified = classifyPage({
          url: response.url,
          html: response.body,
          name,
          declaredHost,
        });

        if (classified.identity === 'official' && official === null) {
          official = { domain: classified.host, url: response.url };
        } else if (classified.identity === 'third-party-profile') {
          thirdParty = [...thirdParty, response.url].slice(0, 3);
        } else if (classified.identity === 'unresolved') {
          mismatch = true;
        }
      } catch {
        // An unsafe or unreachable candidate is skipped.
      }
    }

    // A declared catalogue/partner page is not the official site. Search for the
    // company's real site before falling back to the third-party evidence.
    if (official === null && declaredHost !== null && fetches < this.maxFetches) {
      const before = candidates.length;
      await searchAndAdd();
      const searchPass = candidates.slice(before);

      for (const url of searchPass) {
        if (fetches >= this.maxFetches) break;
        fetches += 1;

        try {
          const response = await this.client.request(url);
          if (response.status < 200 || response.status >= 300) continue;

          const classified = classifyPage({
            url: response.url,
            html: response.body,
            name,
            declaredHost,
          });

          if (classified.identity === 'official' && official === null) {
            official = { domain: classified.host, url: response.url };
          } else if (classified.identity === 'third-party-profile') {
            thirdParty = [...thirdParty, response.url].slice(0, 3);
          } else if (classified.identity === 'unresolved') {
            mismatch = true;
          }
        } catch {
          // An unsafe or unreachable candidate is skipped.
        }
      }
    }

    if (official !== null) {
      return {
        identity: 'official',
        officialDomain: official.domain,
        officialUrl: official.url,
        sourceUrls: [official.url, ...thirdParty].slice(0, 3),
        fetches,
        queries,
      };
    }

    if (thirdParty.length > 0) {
      return {
        identity: 'third-party-profile',
        officialDomain: null,
        officialUrl: null,
        sourceUrls: thirdParty,
        fetches,
        queries,
      };
    }

    return {
      identity: mismatch ? 'mismatch' : 'unresolved',
      officialDomain: null,
      officialUrl: null,
      sourceUrls: [],
      fetches,
      queries,
    };
  }
}
