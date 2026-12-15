/**
 * Contact Discovery V3 — one simple, isolated replacement for the archived
 * Contact Discovery V1/V2 implementation.
 *
 * The version strings are a wire contract with Communication: only this
 * version and its validation contract may become send-eligible. Historical
 * runs stay readable but are never validated again.
 */
export const CONTACT_DISCOVERY_V3_VERSION = 'contact-discovery-v3.1';
export const CONTACT_DISCOVERY_V3_POLICY_VERSION =
  'contact-discovery-v3-policy-v1';
export const CONTACT_DISCOVERY_V3_PROMPT_VERSION =
  'contact-discovery-v3-prompt-v1';
export const CONTACT_DISCOVERY_V3_CONTRACT_VERSION = 4;
export const CONTACT_DISCOVERY_V3_START_KEY_PREFIX =
  'stage05:contact-discovery-v3.1:';
export const CONTACT_DISCOVERY_V3_RERUN_START_KEY_PREFIX =
  'stage05:contact-discovery-v3.1-rerun:';
export const STAGE05_PENDING_STAGE = '05-contact-discovery-pending';

/** Consumer-side check shared by Communication and First Contact. */
export function isCommunicationValidatedVersion(
  version: string | null,
): boolean {
  return version === CONTACT_DISCOVERY_V3_VERSION;
}

export function contactDiscoveryV3StartKey(researchId: string): string {
  return `${CONTACT_DISCOVERY_V3_START_KEY_PREFIX}${researchId}`;
}

export function contactDiscoveryV3RerunStartKey(
  researchId: string,
  idempotencyKey: string,
): string {
  return `${CONTACT_DISCOVERY_V3_RERUN_START_KEY_PREFIX}${researchId}:${idempotencyKey}`;
}

export function isContactDiscoveryV3RerunStartKey(
  startKey: string | null,
): boolean {
  return (
    startKey !== null &&
    startKey.startsWith(CONTACT_DISCOVERY_V3_RERUN_START_KEY_PREFIX)
  );
}

export type ContactDiscoveryLimits = {
  readonly maxCompaniesPerRun: number;
  readonly maxScrapesPerCompany: number;
  readonly maxExaPerCompany: number;
  readonly maxLlmPerCompany: number;
  readonly maxPagesPerPrompt: number;
  readonly maxPromptCharsPerCompany: number;
  readonly concurrency: number;
  readonly runDurationMs: number;
  readonly leaseMs: number;
  readonly heartbeatMs: number;
};

const DEFAULT_LIMITS: ContactDiscoveryLimits = {
  maxCompaniesPerRun: 2_000,
  maxScrapesPerCompany: 5,
  maxExaPerCompany: 2,
  maxLlmPerCompany: 2,
  maxPagesPerPrompt: 5,
  maxPromptCharsPerCompany: 30_000,
  concurrency: 4,
  runDurationMs: 25 * 60 * 1_000,
  leaseMs: 5 * 60 * 1_000,
  heartbeatMs: 30_000,
};

function positiveInt(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
): number {
  const raw = env[name]?.trim();
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Every call cap is configuration, not methodology. The defaults reproduce the
 * successful 15-company experiment; a pilot can lower or raise them without a
 * code change.
 */
export function contactDiscoveryLimits(
  env: NodeJS.ProcessEnv = process.env,
): ContactDiscoveryLimits {
  return {
    maxCompaniesPerRun: positiveInt(
      env,
      'CONTACT_DISCOVERY_MAX_COMPANIES_PER_RUN',
      DEFAULT_LIMITS.maxCompaniesPerRun,
    ),
    maxScrapesPerCompany: positiveInt(
      env,
      'CONTACT_DISCOVERY_MAX_SCRAPES_PER_COMPANY',
      DEFAULT_LIMITS.maxScrapesPerCompany,
    ),
    maxExaPerCompany: positiveInt(
      env,
      'CONTACT_DISCOVERY_MAX_EXA_PER_COMPANY',
      DEFAULT_LIMITS.maxExaPerCompany,
    ),
    maxLlmPerCompany: positiveInt(
      env,
      'CONTACT_DISCOVERY_MAX_LLM_PER_COMPANY',
      DEFAULT_LIMITS.maxLlmPerCompany,
    ),
    maxPagesPerPrompt: positiveInt(
      env,
      'CONTACT_DISCOVERY_MAX_PAGES_PER_PROMPT',
      DEFAULT_LIMITS.maxPagesPerPrompt,
    ),
    maxPromptCharsPerCompany: positiveInt(
      env,
      'CONTACT_DISCOVERY_MAX_PROMPT_CHARS_PER_COMPANY',
      DEFAULT_LIMITS.maxPromptCharsPerCompany,
    ),
    concurrency: positiveInt(
      env,
      'CONTACT_DISCOVERY_CONCURRENCY',
      DEFAULT_LIMITS.concurrency,
    ),
    runDurationMs: positiveInt(
      env,
      'CONTACT_DISCOVERY_RUN_DURATION_MS',
      DEFAULT_LIMITS.runDurationMs,
    ),
    leaseMs: positiveInt(
      env,
      'CONTACT_DISCOVERY_LEASE_MS',
      DEFAULT_LIMITS.leaseMs,
    ),
    heartbeatMs: positiveInt(
      env,
      'CONTACT_DISCOVERY_HEARTBEAT_MS',
      DEFAULT_LIMITS.heartbeatMs,
    ),
  };
}
