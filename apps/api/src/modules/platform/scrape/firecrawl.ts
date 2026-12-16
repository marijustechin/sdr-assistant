import {
  createFirecrawlDiagnostics,
  firecrawlCoordinator,
  type FirecrawlCoordinator,
  type FirecrawlDiagnostics,
  type FirecrawlFailureCategory,
} from './firecrawl-rate-limit.js';
import {
  firecrawlMapResponseSchema,
  firecrawlScrapeResponseSchema,
} from './firecrawl-response.schema.js';
import { fetchWithTimeout } from '../http/fetch-with-timeout.js';

const FIRECRAWL_SCRAPE_TIMEOUT_MS = 60_000;
const FIRECRAWL_MAP_TIMEOUT_MS = 90_000;
const FIRECRAWL_BASE_URL = 'https://api.firecrawl.dev/v2';

export type FirecrawlPage = {
  url: string;
  title: string | null;
  markdown: string;
  links: string[];
};

export class FirecrawlError extends Error {
  constructor(
    readonly category: FirecrawlFailureCategory,
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'FirecrawlError';
  }
}

export type FirecrawlClientOptions = {
  readonly coordinator?: FirecrawlCoordinator;
  readonly fetchImpl?: typeof fetchWithTimeout;
  readonly apiKey?: () => string;
};

function apiKeyFromEnvironment(): string {
  const key = process.env.FIRECRAWL_API_KEY;

  if (!key) {
    throw new Error('FIRECRAWL_API_KEY is missing');
  }

  return key;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJsonRecord(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function secondsToMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, value * 1_000);
  }
  if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim())) {
    return Math.max(0, Number(value.trim()) * 1_000);
  }
  return null;
}

function dateToDelayMs(value: unknown, nowMs: number): number | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed - nowMs) : null;
}

function parseRetryAfterHeader(
  value: string | null,
  nowMs: number,
): number | null {
  if (value === null || value.trim() === '') return null;
  const numeric = secondsToMs(value);
  if (numeric !== null) return numeric;
  return dateToDelayMs(value, nowMs);
}

function parseErrorTextDelays(text: string, nowMs: number): number[] {
  const delays: number[] = [];
  const retryAfter = /retry after\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)/i.exec(
    text,
  );
  if (retryAfter !== null) {
    const numeric = secondsToMs(retryAfter[1]);
    if (numeric !== null) delays.push(numeric);
  }
  const resetAt = /resets?\s+at\s+([^(\n]+)/i.exec(text);
  if (resetAt !== null) {
    const delay = dateToDelayMs(resetAt[1], nowMs);
    if (delay !== null) delays.push(delay);
  }
  return delays;
}

/**
 * Extracts a usable provider retry delay without retaining the provider
 * payload. Header timing, structured JSON fields and the provider's textual
 * reset information are all considered; the longest usable delay wins.
 */
export function parseFirecrawlRetryDelayMs(
  response: Response,
  bodyText: string,
  nowMs: number = Date.now(),
): number | null {
  const delays: number[] = [];
  const header = parseRetryAfterHeader(
    response.headers.get('retry-after'),
    nowMs,
  );
  if (header !== null) delays.push(header);

  const body = parseJsonRecord(bodyText);
  if (body !== null) {
    for (const key of [
      'retry_after_seconds',
      'retryAfterSeconds',
      'retry_after',
      'retryAfter',
    ]) {
      const seconds = secondsToMs(body[key]);
      if (seconds !== null) delays.push(seconds);
    }
    for (const key of ['reset_at', 'resets_at', 'resetAt', 'resetsAt']) {
      const delay = dateToDelayMs(body[key], nowMs);
      if (delay !== null) delays.push(delay);
    }
    if (typeof body.error === 'string') {
      delays.push(...parseErrorTextDelays(body.error, nowMs));
    }
  }

  return delays.length === 0 ? null : Math.max(...delays);
}

function providerMessageCategory(message: string): FirecrawlFailureCategory {
  if (/insufficient[_ ]credits?|credits? (?:are )?exhausted|quota exceeded|payment required/i.test(message)) {
    return 'credits';
  }
  if (/auth(?:entication)?|unauthori[sz]ed|api key/i.test(message)) {
    return 'authentication';
  }
  if (/rate limit|too many requests/i.test(message)) {
    return 'rateLimited';
  }
  return 'permanent';
}

function classifyHttpFailure(
  status: number,
  bodyText: string,
  path: string,
): FirecrawlError {
  const body = parseJsonRecord(bodyText);
  const providerMessage = [
    typeof body?.code === 'string' ? body.code : '',
    typeof body?.error === 'string' ? body.error : '',
  ].join(' ');

  if (status === 401 || status === 403) {
    return new FirecrawlError(
      'authentication',
      `Firecrawl ${path} authentication failed (HTTP ${status})`,
      status,
    );
  }

  if (status === 402 || providerMessageCategory(providerMessage) === 'credits') {
    return new FirecrawlError(
      'credits',
      `Firecrawl ${path} account credit or quota failure (HTTP ${status})`,
      status,
    );
  }

  return new FirecrawlError(
    'permanent',
    `Firecrawl ${path} failed permanently (HTTP ${status})`,
    status,
  );
}

function classifyFetchFailure(error: unknown, path: string): FirecrawlError {
  if (error instanceof FirecrawlError) return error;
  const message = error instanceof Error ? error.message : String(error);

  if (/timed out after|timeout/i.test(message)) {
    return new FirecrawlError(
      'timeout',
      `Firecrawl ${path} request timed out`,
    );
  }

  if (/FIRECRAWL_API_KEY|auth(?:entication)?|unauthori[sz]ed/i.test(message)) {
    return new FirecrawlError(
      'authentication',
      `Firecrawl ${path} authentication is not configured`,
    );
  }

  return new FirecrawlError(
    'network',
    `Firecrawl ${path} network request failed`,
  );
}

function recordFailure(
  diagnostics: FirecrawlDiagnostics,
  error: FirecrawlError,
): FirecrawlError {
  diagnostics.failures[error.category] += 1;
  return error;
}

/**
 * One Firecrawl client instance shares the production coordinator, retry
 * policy and request pacing. Tests can construct an isolated client with a
 * controlled coordinator and fetch implementation.
 */
export class FirecrawlClient {
  private readonly coordinator: FirecrawlCoordinator;
  private readonly fetchImpl: typeof fetchWithTimeout;
  private readonly apiKey: () => string;

  constructor(options: FirecrawlClientOptions = {}) {
    this.coordinator = options.coordinator ?? firecrawlCoordinator;
    this.fetchImpl = options.fetchImpl ?? fetchWithTimeout;
    this.apiKey = options.apiKey ?? apiKeyFromEnvironment;
  }

  async scrapePage(
    url: string,
    diagnostics: FirecrawlDiagnostics = createFirecrawlDiagnostics(),
  ): Promise<FirecrawlPage> {
    const response = await this.request(
      'scrape',
      { url, formats: ['markdown', 'links'] },
      FIRECRAWL_SCRAPE_TIMEOUT_MS,
      diagnostics,
    );

    let text: string;
    try {
      text = await response.text();
    } catch {
      throw recordFailure(
        diagnostics,
        new FirecrawlError(
          'validation',
          'Firecrawl scrape response could not be read',
          response.status,
        ),
      );
    }

    let data: ReturnType<typeof firecrawlScrapeResponseSchema.parse>;
    try {
      data = firecrawlScrapeResponseSchema.parse(JSON.parse(text));
    } catch {
      throw recordFailure(
        diagnostics,
        new FirecrawlError(
          'validation',
          'Firecrawl scrape response was invalid',
          response.status,
        ),
      );
    }

    if (data.success === false) {
      const category = providerMessageCategory(data.error ?? '');
      throw recordFailure(
        diagnostics,
        new FirecrawlError(
          category,
          `Firecrawl scrape failed (${category})`,
          response.status,
        ),
      );
    }

    const markdown = data.data?.markdown?.trim() ?? '';
    if (!markdown) {
      throw recordFailure(
        diagnostics,
        new FirecrawlError(
          'validation',
          'Firecrawl scrape returned no markdown',
          response.status,
        ),
      );
    }

    return {
      url,
      title: data.data?.metadata?.title ?? null,
      markdown,
      links: data.data?.links ?? [],
    };
  }

  async mapSite(
    url: string,
    limit: number = 300,
    diagnostics: FirecrawlDiagnostics = createFirecrawlDiagnostics(),
  ): Promise<string[]> {
    const response = await this.request(
      'map',
      { url, limit },
      FIRECRAWL_MAP_TIMEOUT_MS,
      diagnostics,
    );

    let text: string;
    try {
      text = await response.text();
    } catch {
      throw recordFailure(
        diagnostics,
        new FirecrawlError(
          'validation',
          'Firecrawl map response could not be read',
          response.status,
        ),
      );
    }

    let data: ReturnType<typeof firecrawlMapResponseSchema.parse>;
    try {
      data = firecrawlMapResponseSchema.parse(JSON.parse(text));
    } catch {
      throw recordFailure(
        diagnostics,
        new FirecrawlError(
          'validation',
          'Firecrawl map response was invalid',
          response.status,
        ),
      );
    }

    if (data.success === false) {
      const category = providerMessageCategory(data.error ?? '');
      throw recordFailure(
        diagnostics,
        new FirecrawlError(
          category,
          `Firecrawl map failed (${category})`,
          response.status,
        ),
      );
    }

    return (data.links ?? [])
      .map((link) => (typeof link === 'string' ? link : link.url))
      .filter((link) => typeof link === 'string' && link.length > 0);
  }

  private async request(
    path: string,
    body: object,
    timeoutMs: number,
    diagnostics: FirecrawlDiagnostics,
  ): Promise<Response> {
    const config = this.coordinator.config;
    let rateLimited = false;

    for (let attempt = 0; ; attempt += 1) {
      await this.coordinator.acquire(diagnostics);
      diagnostics.requests += 1;

      let response: Response;
      try {
        response = await this.fetchImpl(
          `${FIRECRAWL_BASE_URL}/${path}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${this.apiKey()}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
          },
          { label: `Firecrawl ${path}`, timeoutMs },
        );
      } catch (error) {
        const failure = classifyFetchFailure(error, path);
        if (failure.category === 'authentication') {
          throw recordFailure(diagnostics, failure);
        }
        throw recordFailure(
          diagnostics,
          new FirecrawlError(
            failure.category,
            failure.message,
            failure.status,
          ),
        );
      }

      if (response.status === 429) {
        diagnostics.rateLimitResponses += 1;
        rateLimited = true;
        const bodyText = await response.text().catch(() => '');
        const providerDelay = parseFirecrawlRetryDelayMs(response, bodyText);

        if (attempt >= config.maxRetries) {
          throw recordFailure(
            diagnostics,
            new FirecrawlError(
              'rateLimited',
              `Firecrawl ${path} rate limit persisted after ${attempt + 1} attempts`,
              429,
            ),
          );
        }

        diagnostics.retries += 1;
        const fallbackDelay = Math.min(
          config.maxRetryDelayMs,
          config.baseRetryDelayMs * 2 ** attempt,
        );
        this.coordinator.onRateLimit(providerDelay, fallbackDelay);
        continue;
      }

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw recordFailure(
          diagnostics,
          classifyHttpFailure(response.status, bodyText, path),
        );
      }

      if (rateLimited) diagnostics.recoveredRequests += 1;
      return response;
    }
  }
}

const defaultClient = new FirecrawlClient();

/** Scrapes one URL into clean markdown plus the links found on the page. */
export function scrapePage(
  url: string,
  diagnostics: FirecrawlDiagnostics = createFirecrawlDiagnostics(),
): Promise<FirecrawlPage> {
  return defaultClient.scrapePage(url, diagnostics);
}

/** Lists the URLs Firecrawl can discover on a site. */
export function mapSite(
  url: string,
  limit: number = 300,
  diagnostics: FirecrawlDiagnostics = createFirecrawlDiagnostics(),
): Promise<string[]> {
  return defaultClient.mapSite(url, limit, diagnostics);
}
