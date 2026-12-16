import type { DeepSeekResponse } from '../platform/llm/llm.types.js';
import type { LLMConfig } from '../platform/llm/llm.types.js';
import { LLM_CONFIG_FLASH } from '../platform/llm/llm-config.js';
import {
  createFirecrawlDiagnostics,
  type FirecrawlDiagnostics,
} from '../platform/scrape/firecrawl-rate-limit.js';
import { CONTACT_DISCOVERY_SYSTEM_PROMPT } from './contact-discovery.prompt.js';
import type { ContactDiscoveryLimits } from './contact-discovery.constants.js';
import type {
  CompanyRunResult,
  ContactEvidence,
  ContactPage,
  LlmAnswer,
  ResearchSource,
  SourceCompany,
  ValidatedContact,
} from './contact-discovery.types.js';
import { emptyUsage } from './contact-discovery.types.js';
import {
  hostOf,
  normalizeWebsite,
  parseLlmAnswer,
  validateContacts,
} from './contact-discovery.validator.js';

export type SearchHit = {
  readonly url: string;
  readonly title: string | null;
};

export type ContactDiscoveryDeps = {
  readonly scrapePage: (
    url: string,
    diagnostics?: FirecrawlDiagnostics,
  ) => Promise<ContactPage>;
  readonly searchExa: (
    query: string,
    results: number,
    country: string,
  ) => Promise<readonly SearchHit[]>;
  readonly llmChat: (
    config: LLMConfig,
    systemPrompt: string,
    userContent: object,
  ) => Promise<DeepSeekResponse>;
};

type ContactMention = {
  readonly email: string;
  readonly context: string;
};

const EMAIL_PATTERN = /[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sanitizedProviderError(error: unknown): string {
  const message = errorMessage(error);
  const boundary = message.search(/[{\n]/);
  const safe = (boundary < 0 ? message : message.slice(0, boundary)).trim();
  return safe.length > 300 ? `${safe.slice(0, 300)}…` : safe;
}

function contactMentions(page: ContactPage): ContactMention[] {
  const text = `${page.markdown}\n${page.links.join('\n')}`;
  const lower = text.toLowerCase();
  const seen = new Set<string>();
  const mentions: ContactMention[] = [];

  for (const match of text.match(EMAIL_PATTERN) ?? []) {
    const email = match.toLowerCase();
    if (seen.has(email)) continue;
    seen.add(email);

    const index = lower.indexOf(email);
    const context =
      index < 0
        ? ''
        : text.slice(Math.max(0, index - 280), index + email.length + 280);

    mentions.push({ email, context: context.replace(/\s+/g, ' ').trim() });
    if (mentions.length >= 20) break;
  }

  return mentions;
}

function truncatePage(page: ContactPage, budget: number): string {
  const markdown = page.markdown.replace(/\r/g, '').trim();
  if (markdown.length <= budget) return markdown;

  const head = Math.max(1_200, budget - 1_800);
  return `${markdown.slice(0, head)}\n\n[...]\n\n${markdown.slice(-1_500)}`;
}

function promptPages(
  pages: readonly ContactPage[],
  limits: ContactDiscoveryLimits,
): Array<{
  url: string;
  title: string | null;
  text: string;
  contactMentions: readonly ContactMention[];
}> {
  const selected = pages.slice(0, limits.maxPagesPerPrompt);
  const budget = Math.max(
    1_200,
    Math.floor(limits.maxPromptCharsPerCompany / Math.max(1, selected.length)),
  );

  return selected.map((page) => ({
    url: page.url,
    title: page.title,
    text: truncatePage(page, budget),
    contactMentions: contactMentions(page),
  }));
}

function contactLinks(page: ContactPage): string[] {
  let base: URL;
  try {
    base = new URL(page.url);
  } catch {
    return [];
  }
  const baseHost = base.hostname.replace(/^www\./, '');
  const scored: Array<{ url: string; score: number }> = [];

  for (const raw of page.links) {
    let url: URL;
    try {
      url = new URL(raw, page.url);
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
    if (/\.(pdf|zip|jpg|jpeg|png|webp|gif|svg|docx?|xlsx?)(\?|$)/i.test(url.pathname)) {
      continue;
    }
    if (url.hostname.replace(/^www\./, '') !== baseHost) continue;

    const value = `${url.pathname}${url.search}`.toLowerCase();
    if (/(privacy|terms|cookie|cart|checkout|login|account|search)/.test(value)) {
      continue;
    }

    let score = 0;
    if (/(contact|kontakt|susisiek|rekvizit)/.test(value)) score += 10;
    if (/(about|apie|imprint|impressum|par-mums|mums|team|company|imone)/.test(value)) {
      score += 4;
    }
    if (score === 0) continue;

    scored.push({ url: url.toString(), score });
  }

  return [...new Map(scored.map((item) => [item.url, item])).values()]
    .sort((left, right) => right.score - left.score)
    .slice(0, 3)
    .map((item) => item.url);
}

function commercialFitOf(answer: LlmAnswer | null): {
  fit: LlmAnswer['commercialFit'];
  reason: string | null;
} {
  if (answer === null) return { fit: 'uncertain', reason: null };
  if (answer.commercialFit === 'mismatch' && answer.commercialReason === null) {
    return { fit: 'uncertain', reason: null };
  }
  return { fit: answer.commercialFit, reason: answer.commercialReason };
}

/**
 * The whole per-company methodology: read the known site, follow contact
 * links, ask one bounded question, and only run the supplementary search when
 * there are no contacts or ownership is still uncertain.
 */
export async function discoverCompany(input: {
  readonly company: SourceCompany;
  readonly source: ResearchSource;
  readonly limits: ContactDiscoveryLimits;
  readonly deps: ContactDiscoveryDeps;
}): Promise<CompanyRunResult> {
  const { company, source, limits, deps } = input;
  const usage = emptyUsage();
  const firecrawlDiagnostics = createFirecrawlDiagnostics();
  const pages: ContactPage[] = [];
  const seenUrls = new Set<string>();
  const evidence = new Map<string, ContactEvidence>();
  const exaQueries: Array<{
    query: string;
    results: Array<{ url: string; title: string | null }>;
  }> = [];
  let scrapeCount = 0;
  let exaCount = 0;
  let llmCount = 0;
  let providerError: string | null = null;
  let llmFailure: string | null = null;

  const scrape = async (url: string): Promise<ContactPage | null> => {
    if (scrapeCount >= limits.maxScrapesPerCompany) return null;
    if (seenUrls.has(url)) return null;
    seenUrls.add(url);
    scrapeCount += 1;

    try {
      const page = await deps.scrapePage(url, firecrawlDiagnostics);
      usage.fetches += 1;
      pages.push(page);
      evidence.set(`page:${page.url}`, {
        origin: 'firecrawl',
        method: 'page',
        sourceUrl: page.url,
      });
      return page;
    } catch (error) {
      providerError ??= sanitizedProviderError(error);
      return null;
    }
  };

  const search = async (query: string): Promise<SearchHit[]> => {
    if (exaCount >= limits.maxExaPerCompany) return [];
    exaCount += 1;

    try {
      const results = await deps.searchExa(query, 5, source.targetCountry);
      usage.searches += 1;
      exaQueries.push({
        query,
        results: results.map((result) => ({
          url: result.url,
          title: result.title,
        })),
      });
      for (const result of results) {
        evidence.set(`exa:${result.url}`, {
          origin: 'exa',
          method: 'search',
          sourceUrl: result.url,
        });
      }
      return [...results];
    } catch (error) {
      providerError ??= sanitizedProviderError(error);
      return [];
    }
  };

  const ask = async (attempt: number): Promise<LlmAnswer | null> => {
    if (llmCount >= limits.maxLlmPerCompany) return null;
    if (pages.length === 0) return null;
    llmCount += 1;
    usage.llmCalls += 1;

    const body = {
      product: {
        name: source.productName,
        description: source.productDescription,
        commercialContext: source.commercialContext,
        targetCountry: source.targetCountry,
      },
      company: {
        name: company.name,
        website: company.website,
        country: company.country,
        researchClassification: company.researchClassification,
        researchNote: company.researchNote,
        evidenceUrls: company.evidenceUrls,
      },
      pages: promptPages(pages, limits),
    };

    try {
      const response = await deps.llmChat(
        { ...LLM_CONFIG_FLASH, max_tokens: 2_500 },
        CONTACT_DISCOVERY_SYSTEM_PROMPT,
        body,
      );
      usage.promptTokens += response.usage?.prompt_tokens ?? 0;
      usage.completionTokens += response.usage?.completion_tokens ?? 0;
      const content = response.choices?.[0]?.message?.content ?? '';
      const answer = parseLlmAnswer(content);
      if (answer === null) {
        llmFailure = `LLM_JSON_INVALID attempt ${attempt}`;
        return null;
      }
      return answer;
    } catch (error) {
      llmFailure = `LLM_FAILED attempt ${attempt}: ${sanitizedProviderError(error)}`;
      return null;
    }
  };

  const scrapeContactLinks = async (): Promise<void> => {
    for (const page of [...pages]) {
      for (const link of contactLinks(page)) {
        await scrape(link);
      }
    }
  };

  const website = normalizeWebsite(company.website);
  // Only the company's own declared website establishes first-party identity.
  // An evidence URL or a catalogue card never turns its operator into the
  // subject company.
  const domain = website === null ? null : hostOf(website);
  const initialUrls: string[] = [];

  if (website !== null) {
    initialUrls.push(website);
  } else {
    initialUrls.push(...company.evidenceUrls.slice(0, 2));
    const results = await search(`${company.name} ${source.targetCountry}`);
    initialUrls.push(...results.slice(0, 3).map((result) => result.url));
  }

  for (const url of [...new Set(initialUrls)].slice(0, 3)) {
    await scrape(url);
    if (website !== null) break;
  }

  if (pages.length === 0) {
    const results = await search(`${company.name} ${source.targetCountry}`);
    for (const result of results.slice(0, 2)) await scrape(result.url);
  }

  if (pages.length === 0) {
    for (const url of company.evidenceUrls.slice(0, 2)) await scrape(url);
  }

  await scrapeContactLinks();

  let answer = await ask(1);
  let contacts = answer === null ? [] : validateContacts(answer, pages, domain, 3);

  const needsSupplement =
    answer !== null &&
    pages.length > 0 &&
    ((contacts.length === 0 && answer.commercialFit !== 'mismatch') ||
      (contacts.length > 0 && contacts.every((contact) => !contact.confirmed)));

  if (needsSupplement) {
    const results = await search(
      `${company.name} kontakti ${source.targetCountry}`,
    );
    for (const result of results.slice(0, 2)) await scrape(result.url);
    for (const url of company.evidenceUrls.slice(0, 2)) await scrape(url);
    await scrapeContactLinks();

    const second = await ask(2);
    if (second !== null) {
      answer = second;
      contacts = validateContacts(answer, pages, domain, 3);
    }
  }

  const technicalFailure =
    llmFailure !== null || (pages.length === 0 && providerError !== null);

  if (technicalFailure) usage.technicalFailures = 1;
  usage.firecrawlRequests = firecrawlDiagnostics.requests;
  usage.firecrawlRateLimitResponses = firecrawlDiagnostics.rateLimitResponses;
  usage.firecrawlRetries = firecrawlDiagnostics.retries;
  usage.firecrawlWaitMs = firecrawlDiagnostics.waitMs;
  usage.firecrawlRecoveredRequests = firecrawlDiagnostics.recoveredRequests;
  usage.firecrawlRateLimitFailures = firecrawlDiagnostics.failures.rateLimited;
  usage.firecrawlAuthenticationFailures =
    firecrawlDiagnostics.failures.authentication;
  usage.firecrawlCreditFailures = firecrawlDiagnostics.failures.credits;
  usage.firecrawlTimeoutFailures = firecrawlDiagnostics.failures.timeout;
  usage.firecrawlNetworkFailures = firecrawlDiagnostics.failures.network;
  usage.firecrawlPermanentFailures = firecrawlDiagnostics.failures.permanent;
  usage.firecrawlValidationFailures = firecrawlDiagnostics.failures.validation;
  usage.contactsExtracted = answer?.contacts.length ?? 0;
  usage.contactsConfirmed = contacts.filter((contact) => contact.confirmed).length;
  usage.contactsUnconfirmed = contacts.length - usage.contactsConfirmed;

  const commercial = commercialFitOf(answer);
  const homepage = pages[0] ?? null;

  return {
    company,
    commercialFit: commercial.fit,
    commercialReason:
      commercial.reason ??
      (technicalFailure
        ? 'Contact discovery could not read this company technically.'
        : null),
    contacts,
    technicalFailure,
    error: llmFailure ?? (pages.length === 0 ? providerError : null),
    pages: pages.map((page) => ({
      url: page.url,
      title: page.title,
      markdownChars: page.markdown.length,
    })),
    homepage:
      homepage === null
        ? null
        : {
            url: homepage.url,
            status: null,
            error: providerError,
          },
    exaQueries,
    evidenceSources: [...evidence.values()],
    usage,
  };
}
