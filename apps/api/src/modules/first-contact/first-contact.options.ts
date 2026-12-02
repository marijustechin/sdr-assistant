/**
 * Tunable limits of the first-contact execution core.
 *
 * The defaults are deliberately small and local: one 30 s tick, one SMTP
 * exchange per tick, a durable `nextSendAt` for pacing and leases long enough to
 * cover one exchange. Nothing here starts the scheduler; `schedulerEnabled` is
 * false unless `FIRST_CONTACT_SCHEDULER_ENABLED=true` is supplied explicitly.
 */

export const FIRST_CONTACT_STORE = 'FIRST_CONTACT_STORE';
export const FIRST_CONTACT_MAILBOX = 'FIRST_CONTACT_MAILBOX';
export const FIRST_CONTACT_HISTORY = 'FIRST_CONTACT_HISTORY';
export const FIRST_CONTACT_SEMANTIC = 'FIRST_CONTACT_SEMANTIC';
export const FIRST_CONTACT_DELIVERY = 'FIRST_CONTACT_DELIVERY';
export const FIRST_CONTACT_SENT_COPY = 'FIRST_CONTACT_SENT_COPY';
export const FIRST_CONTACT_POLICY = 'FIRST_CONTACT_POLICY';
export const FIRST_CONTACT_MESSAGE_IDS = 'FIRST_CONTACT_MESSAGE_IDS';
export const FIRST_CONTACT_BODY_CIPHER = 'FIRST_CONTACT_BODY_CIPHER';
export const FIRST_CONTACT_OPTIONS = 'FIRST_CONTACT_OPTIONS';

export const FIRST_CONTACT_POLICY_VERSION = 'first-contact-v1';

export const FIRST_CONTACT_SCHEDULER_ENV =
  'FIRST_CONTACT_SCHEDULER_ENABLED';

/**
 * The in-process scheduler is opt-in. It is never enabled merely because a
 * demonstration or commercial policy configuration is present; the owner must
 * set the explicit flag so a scheduled or Start-now execution can be processed.
 */
export function isFirstContactSchedulerEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env[FIRST_CONTACT_SCHEDULER_ENV]?.trim().toLowerCase() === 'true';
}

export const FIRST_CONTACT_INTERVAL_DEFAULT_MINUTES = 5;
export const FIRST_CONTACT_INTERVAL_MIN_MINUTES = 1;
export const FIRST_CONTACT_INTERVAL_MAX_MINUTES = 120;

export const FIRST_CONTACT_FAILURE = {
  RESEARCH_NOT_COMPLETED: 'RESEARCH_NOT_COMPLETED',
  COMMUNICATION_NOT_CONFIGURED: 'COMMUNICATION_NOT_CONFIGURED',
  EMAIL_ACCOUNT_UNAVAILABLE: 'EMAIL_ACCOUNT_UNAVAILABLE',
  SMTP_NOT_VERIFIED: 'SMTP_NOT_VERIFIED',
  QUEUE_NOT_PREPARED: 'QUEUE_NOT_PREPARED',
  COVERAGE_NOT_ACKNOWLEDGED: 'COVERAGE_NOT_ACKNOWLEDGED',
  MAILBOX_SYNC_FAILED: 'MAILBOX_SYNC_FAILED',
  HISTORY_INCOMPLETE: 'HISTORY_INCOMPLETE',
  HISTORY_REBUILD_FAILED: 'HISTORY_REBUILD_FAILED',
  HISTORY_REFRESH_FAILED: 'HISTORY_REFRESH_FAILED',
  POLICY_NOT_CONFIGURED: 'POLICY_NOT_CONFIGURED',
  POLICY_BLOCKED: 'POLICY_BLOCKED',
  CONFIGURATION_CHANGED: 'CONFIGURATION_CHANGED',
  EXECUTION_STATE_INVALID: 'EXECUTION_STATE_INVALID',
} as const;

export type FirstContactFailureCode =
  (typeof FIRST_CONTACT_FAILURE)[keyof typeof FIRST_CONTACT_FAILURE];

export type FirstContactOptions = {
  /**
   * The in-process scheduler starts only when this is true. It defaults to
   * false so application startup cannot activate a live first-contact run while
   * live sending is unauthorized.
   */
  readonly schedulerEnabled: boolean;
  readonly tickMs: number;
  readonly preflightLeaseMs: number;
  readonly sendLeaseMs: number;
  readonly globalSendLeaseMs: number;
  /** A `SENDING` attempt older than this is recovered as `UNCERTAIN`. */
  readonly staleSendMs: number;
  /** Recheck mailbox/history freshness during a long run after this gap. */
  readonly historyRecheckMs: number;
  readonly historyRefreshBackoffMs: number;
  readonly idleRetryMs: number;
  readonly maxRecipientsPerTick: number;
  readonly maxExecutionsPerTick: number;
  readonly defaultIntervalMinutes: number;
  readonly minIntervalMinutes: number;
  readonly maxIntervalMinutes: number;
  readonly policyVersion: string;
  readonly now: () => Date;
};

export function defaultFirstContactOptions(): FirstContactOptions {
  return {
    schedulerEnabled: false,
    tickMs: 30_000,
    preflightLeaseMs: 10 * 60_000,
    sendLeaseMs: 3 * 60_000,
    globalSendLeaseMs: 3 * 60_000,
    staleSendMs: 5 * 60_000,
    historyRecheckMs: 30 * 60_000,
    historyRefreshBackoffMs: 15 * 60_000,
    idleRetryMs: 1_000,
    maxRecipientsPerTick: 25,
    maxExecutionsPerTick: 10,
    defaultIntervalMinutes: FIRST_CONTACT_INTERVAL_DEFAULT_MINUTES,
    minIntervalMinutes: FIRST_CONTACT_INTERVAL_MIN_MINUTES,
    maxIntervalMinutes: FIRST_CONTACT_INTERVAL_MAX_MINUTES,
    policyVersion: FIRST_CONTACT_POLICY_VERSION,
    now: () => new Date(),
  };
}
