import { describe, expect, it, vi } from 'vitest';

import {
  FirecrawlClient,
  FirecrawlError,
  parseFirecrawlRetryDelayMs,
} from '../src/modules/platform/scrape/firecrawl.js';
import {
  createFirecrawlDiagnostics,
  FirecrawlCoordinator,
  firecrawlRateLimitConfig,
  type FirecrawlRateLimitConfig,
} from '../src/modules/platform/scrape/firecrawl-rate-limit.js';

const TEST_CONFIG: FirecrawlRateLimitConfig = {
  maxRetries: 2,
  baseRetryDelayMs: 100,
  maxRetryDelayMs: 1_000,
  jitterMs: 0,
  minRequestIntervalMs: 0,
};

function fakeCoordinator(overrides: Partial<FirecrawlRateLimitConfig> = {}) {
  let now = 0;
  const waits: number[] = [];
  const coordinator = new FirecrawlCoordinator(
    { ...TEST_CONFIG, ...overrides },
    {
      now: () => now,
      sleep: async (ms) => {
        waits.push(ms);
        now += ms;
      },
      random: () => 0,
    },
  );

  return { coordinator, waits, now: () => now };
}

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function success(markdown = 'Alpha content'): Response {
  return jsonResponse(200, {
    success: true,
    data: {
      markdown,
      links: [],
      metadata: { title: 'Alpha' },
    },
  });
}

function clientFor(
  responses: ReadonlyArray<Response | (() => Response)>,
  config: Partial<FirecrawlRateLimitConfig> = {},
) {
  const state = fakeCoordinator(config);
  const queue = [...responses];
  const fetchImpl = vi.fn(async () => {
    const next = queue.shift();
    if (next === undefined) throw new Error('unexpected Firecrawl request');
    return typeof next === 'function' ? next() : next;
  });
  const client = new FirecrawlClient({
    coordinator: state.coordinator,
    fetchImpl,
    apiKey: () => 'synthetic-key',
  });

  return { client, fetchImpl, ...state };
}

function rateLimitResponse(
  options: {
    body?: Record<string, unknown>;
    headers?: Record<string, string>;
  } = {},
): Response {
  return jsonResponse(
    429,
    options.body ?? {
      success: false,
      error: 'Rate limit exceeded',
    },
    options.headers,
  );
}

describe('Firecrawl rate-limit resilience', () => {
  it('uses conservative documented defaults and accepts environment overrides', () => {
    expect(firecrawlRateLimitConfig({} as NodeJS.ProcessEnv)).toEqual({
      maxRetries: 4,
      baseRetryDelayMs: 2_000,
      maxRetryDelayMs: 120_000,
      jitterMs: 500,
      minRequestIntervalMs: 1_000,
    });

    expect(
      firecrawlRateLimitConfig({
        FIRECRAWL_MAX_RETRIES: '0',
        FIRECRAWL_RETRY_BASE_MS: '750',
        FIRECRAWL_RETRY_MAX_MS: '10000',
        FIRECRAWL_JITTER_MS: '0',
        FIRECRAWL_MIN_REQUEST_INTERVAL_MS: '0',
      } as NodeJS.ProcessEnv),
    ).toEqual({
      maxRetries: 0,
      baseRetryDelayMs: 750,
      maxRetryDelayMs: 10_000,
      jitterMs: 0,
      minRequestIntervalMs: 0,
    });
  });

  it('retries a 429 using provider retry_after_seconds and reports recovery', async () => {
    const { client, fetchImpl, waits } = clientFor([
      rateLimitResponse({
        body: {
          success: false,
          error: 'Rate limit exceeded. Retry after 1s.',
          retry_after_seconds: 1,
        },
      }),
      success(),
    ]);
    const diagnostics = createFirecrawlDiagnostics();

    const page = await client.scrapePage('https://alpha.example/', diagnostics);

    expect(page.markdown).toBe('Alpha content');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(waits).toEqual([1_000]);
    expect(diagnostics.requests).toBe(2);
    expect(diagnostics.rateLimitResponses).toBe(1);
    expect(diagnostics.retries).toBe(1);
    expect(diagnostics.recoveredRequests).toBe(1);
    expect(diagnostics.waitMs).toBe(1_000);
    expect(diagnostics.failures.rateLimited).toBe(0);
  });

  it('respects Retry-After header timing before retrying', async () => {
    const { client, waits } = clientFor([
      rateLimitResponse({ headers: { 'Retry-After': '2' } }),
      success(),
    ], { maxRetryDelayMs: 10_000 });

    await client.scrapePage(
      'https://alpha.example/',
      createFirecrawlDiagnostics(),
    );

    expect(waits).toEqual([2_000]);
  });

  it('uses bounded exponential fallback when retry timing is absent or malformed', async () => {
    const { client, waits } = clientFor([
      rateLimitResponse({
        body: { success: false, error: 'Rate limit exceeded', retry_after_seconds: 'not-a-number' },
      }),
      success(),
    ]);

    await client.scrapePage(
      'https://alpha.example/',
      createFirecrawlDiagnostics(),
    );

    expect(waits).toEqual([100]);
  });

  it('parses header, structured body and textual reset timing conservatively', () => {
    const now = Date.UTC(2026, 11, 15, 14, 45, 30);
    const headerResponse = new Response('', {
      status: 429,
      headers: { 'Retry-After': '3' },
    });
    expect(parseFirecrawlRetryDelayMs(headerResponse, '', now)).toBe(3_000);

    const bodyResponse = new Response('', { status: 429 });
    expect(
      parseFirecrawlRetryDelayMs(
        bodyResponse,
        JSON.stringify({ retry_after_seconds: 4 }),
        now,
      ),
    ).toBe(4_000);
    expect(
      parseFirecrawlRetryDelayMs(
        bodyResponse,
        JSON.stringify({ error: 'Limit reached. Retry after 7s.' }),
        now,
      ),
    ).toBe(7_000);
    expect(
      parseFirecrawlRetryDelayMs(
        bodyResponse,
        JSON.stringify({
          error: 'Rate limit exceeded. resets at Tue Dec 15 2026 14:45:58 GMT+0000',
        }),
        now,
      ),
    ).toBeGreaterThanOrEqual(28_000);
    expect(parseFirecrawlRetryDelayMs(bodyResponse, 'not-json', now)).toBeNull();
  });

  it('applies jitter to provider cooldown timing', () => {
    const coordinator = new FirecrawlCoordinator(
      { ...TEST_CONFIG, jitterMs: 100, maxRetryDelayMs: 10_000 },
      { now: () => 0, sleep: async () => undefined, random: () => 0.5 },
    );

    expect(coordinator.onRateLimit(null, 1_000)).toBe(1_050);
  });

  it('shares cooldown and spaces retries after cooldown expiration', async () => {
    const { coordinator, waits } = fakeCoordinator({
      minRequestIntervalMs: 250,
    });

    coordinator.onRateLimit(500, 100);
    await Promise.all([
      coordinator.acquire(),
      coordinator.acquire(),
      coordinator.acquire(),
    ]);

    expect(waits).toEqual([500, 250, 250]);
  });

  it('exhausts retries without waiting forever and records the category', async () => {
    const { client, fetchImpl, waits } = clientFor(
      [rateLimitResponse(), rateLimitResponse(), rateLimitResponse()],
      { maxRetries: 2, baseRetryDelayMs: 100, maxRetryDelayMs: 1_000 },
    );
    const diagnostics = createFirecrawlDiagnostics();

    await expect(
      client.scrapePage('https://alpha.example/', diagnostics),
    ).rejects.toMatchObject({
      name: 'FirecrawlError',
      category: 'rateLimited',
    });

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(waits).toEqual([100, 200]);
    expect(diagnostics.requests).toBe(3);
    expect(diagnostics.rateLimitResponses).toBe(3);
    expect(diagnostics.retries).toBe(2);
    expect(diagnostics.recoveredRequests).toBe(0);
    expect(diagnostics.failures.rateLimited).toBe(1);
  });

  it('does not retry authentication or credit failures', async () => {
    const auth = clientFor([
      jsonResponse(401, { success: false, error: 'Unauthorized' }),
    ]);
    const authDiagnostics = createFirecrawlDiagnostics();
    await expect(
      auth.client.scrapePage('https://alpha.example/', authDiagnostics),
    ).rejects.toBeInstanceOf(FirecrawlError);
    expect(auth.fetchImpl).toHaveBeenCalledTimes(1);
    expect(authDiagnostics.retries).toBe(0);
    expect(authDiagnostics.failures.authentication).toBe(1);

    const credits = clientFor([
      jsonResponse(402, {
        success: false,
        error: 'Insufficient credits',
      }),
    ]);
    const creditDiagnostics = createFirecrawlDiagnostics();
    await expect(
      credits.client.scrapePage('https://alpha.example/', creditDiagnostics),
    ).rejects.toMatchObject({ category: 'credits' });
    expect(credits.fetchImpl).toHaveBeenCalledTimes(1);
    expect(creditDiagnostics.retries).toBe(0);
    expect(creditDiagnostics.failures.credits).toBe(1);

    const permanent = clientFor([
      jsonResponse(500, { success: false, error: 'Internal error' }),
    ]);
    const permanentDiagnostics = createFirecrawlDiagnostics();
    await expect(
      permanent.client.scrapePage(
        'https://alpha.example/',
        permanentDiagnostics,
      ),
    ).rejects.toMatchObject({ category: 'permanent' });
    expect(permanent.fetchImpl).toHaveBeenCalledTimes(1);
    expect(permanentDiagnostics.retries).toBe(0);
    expect(permanentDiagnostics.failures.permanent).toBe(1);
  });

  it('classifies timeouts and invalid responses without retry storms', async () => {
    const timeoutState = fakeCoordinator();
    const timeoutClient = new FirecrawlClient({
      coordinator: timeoutState.coordinator,
      fetchImpl: async () => {
        throw new Error('Firecrawl scrape timed out after 60000 ms');
      },
      apiKey: () => 'synthetic-key',
    });
    const timeoutDiagnostics = createFirecrawlDiagnostics();
    await expect(
      timeoutClient.scrapePage(
        'https://alpha.example/',
        timeoutDiagnostics,
      ),
    ).rejects.toMatchObject({ category: 'timeout' });
    expect(timeoutDiagnostics.requests).toBe(1);
    expect(timeoutDiagnostics.retries).toBe(0);
    expect(timeoutDiagnostics.failures.timeout).toBe(1);

    const invalid = clientFor([
      jsonResponse(200, { success: true, data: { markdown: '' } }),
    ]);
    const invalidDiagnostics = createFirecrawlDiagnostics();
    await expect(
      invalid.client.scrapePage(
        'https://alpha.example/',
        invalidDiagnostics,
      ),
    ).rejects.toMatchObject({ category: 'validation' });
    expect(invalidDiagnostics.failures.validation).toBe(1);
  });
});
