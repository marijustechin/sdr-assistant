export type FirecrawlFailureCategory =
  | 'rateLimited'
  | 'authentication'
  | 'credits'
  | 'timeout'
  | 'network'
  | 'permanent'
  | 'validation';

export type FirecrawlDiagnostics = {
  requests: number;
  rateLimitResponses: number;
  retries: number;
  waitMs: number;
  recoveredRequests: number;
  failures: Record<FirecrawlFailureCategory, number>;
};

export function createFirecrawlDiagnostics(): FirecrawlDiagnostics {
  return {
    requests: 0,
    rateLimitResponses: 0,
    retries: 0,
    waitMs: 0,
    recoveredRequests: 0,
    failures: {
      rateLimited: 0,
      authentication: 0,
      credits: 0,
      timeout: 0,
      network: 0,
      permanent: 0,
      validation: 0,
    },
  };
}

export type FirecrawlRateLimitConfig = {
  readonly maxRetries: number;
  readonly baseRetryDelayMs: number;
  readonly maxRetryDelayMs: number;
  readonly jitterMs: number;
  readonly minRequestIntervalMs: number;
};

function integerSetting(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  allowZero: boolean,
): number {
  const raw = env[name]?.trim();
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && (allowZero ? parsed >= 0 : parsed > 0)
    ? parsed
    : fallback;
}

/**
 * Firecrawl throttling is operational configuration, not a subscription-plan
 * assumption. The defaults are deliberately conservative and every value can
 * be changed without a code change.
 */
export function firecrawlRateLimitConfig(
  env: NodeJS.ProcessEnv = process.env,
): FirecrawlRateLimitConfig {
  return {
    maxRetries: integerSetting(env, 'FIRECRAWL_MAX_RETRIES', 4, true),
    baseRetryDelayMs: integerSetting(
      env,
      'FIRECRAWL_RETRY_BASE_MS',
      2_000,
      false,
    ),
    maxRetryDelayMs: integerSetting(
      env,
      'FIRECRAWL_RETRY_MAX_MS',
      120_000,
      false,
    ),
    jitterMs: integerSetting(env, 'FIRECRAWL_JITTER_MS', 500, true),
    minRequestIntervalMs: integerSetting(
      env,
      'FIRECRAWL_MIN_REQUEST_INTERVAL_MS',
      1_000,
      true,
    ),
  };
}

export type FirecrawlCoordinatorOptions = {
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly random?: () => number;
};

export type FirecrawlCooldownListener = (cooldownUntilMs: number) => void;

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Process-wide Firecrawl request coordinator.
 *
 * The deployment runs one API process with in-process Contact Discovery
 * workers. A single shared coordinator is therefore the simplest mechanism
 * that makes all of those workers observe the same pacing and the same
 * provider cooldown. It serializes request admission, not response handling,
 * so legitimate page work can still run concurrently.
 */
export class FirecrawlCoordinator {
  private cooldownUntilMs = 0;
  private nextRequestAtMs = 0;
  private schedule: Promise<void> = Promise.resolve();
  private readonly listeners = new Set<FirecrawlCooldownListener>();
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;

  constructor(
    readonly config: FirecrawlRateLimitConfig,
    options: FirecrawlCoordinatorOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
    this.random = options.random ?? Math.random;
  }

  /**
   * Waits for the shared cooldown and the next pacing slot, then reserves the
   * slot. The loop rechecks the cooldown because another in-flight request may
   * extend it while this caller is sleeping.
   */
  async acquire(diagnostics?: FirecrawlDiagnostics): Promise<void> {
    const startedAt = this.now();
    const previous = this.schedule;
    let release = (): void => undefined;
    this.schedule = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;

    try {
      for (;;) {
        const readyAt = Math.max(this.cooldownUntilMs, this.nextRequestAtMs);
        const waitMs = Math.max(0, readyAt - this.now());
        if (waitMs === 0) break;
        await this.sleep(waitMs);
      }

      const current = this.now();
      const jitter = Math.floor(this.random() * this.config.jitterMs);
      this.nextRequestAtMs =
        current + this.config.minRequestIntervalMs + jitter;

      if (diagnostics !== undefined) {
        diagnostics.waitMs += Math.max(0, current - startedAt);
      }
    } finally {
      release();
    }
  }

  /**
   * Applies a shared cooldown. Provider timing wins when present; the
   * exponential fallback is used when no usable provider timing was returned.
   * Jitter prevents simultaneous retries at cooldown expiry.
   */
  onRateLimit(
    providerDelayMs: number | null,
    fallbackDelayMs: number,
  ): number {
    const base =
      providerDelayMs !== null && Number.isFinite(providerDelayMs)
        ? Math.max(0, providerDelayMs)
        : Math.max(0, fallbackDelayMs);
    const jitter = Math.floor(this.random() * this.config.jitterMs);
    const applied = Math.min(
      this.config.maxRetryDelayMs,
      base + jitter,
    );
    const until = this.now() + applied;

    if (until > this.cooldownUntilMs) {
      this.cooldownUntilMs = until;
      for (const listener of this.listeners) {
        try {
          listener(until);
        } catch {
          // A persistence listener must never break provider retry handling.
        }
      }
    }

    return until;
  }

  cooldownUntil(): number {
    return this.cooldownUntilMs;
  }

  subscribeCooldown(listener: FirecrawlCooldownListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const firecrawlCoordinator = new FirecrawlCoordinator(
  firecrawlRateLimitConfig(),
);
