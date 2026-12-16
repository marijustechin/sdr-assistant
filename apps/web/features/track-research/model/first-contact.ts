import type {
  FirstContactCounts,
  FirstContactExecution,
  FirstContactState,
  FirstContactStatus,
  FirstContactStartMode,
  RecipientQueueStatus,
  RecipientSkipReason,
} from '@/entities/research/client';
import { parseVilniusDateTime } from '@/shared/lib/format';

export const FIRST_CONTACT_INTERVAL_DEFAULT = 5;
export const FIRST_CONTACT_INTERVAL_MIN = 1;
export const FIRST_CONTACT_INTERVAL_MAX = 120;

export const FIRST_CONTACT_STATUS_LABELS: Record<FirstContactStatus, string> = {
  SCHEDULED: 'Scheduled',
  PREFLIGHT: 'Checking history',
  RUNNING: 'Running',
  PAUSED: 'Paused',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  FAILED: 'Failed',
};

export const FIRST_CONTACT_STATUS_TONES: Record<
  FirstContactStatus,
  'ok' | 'error' | 'muted'
> = {
  SCHEDULED: 'muted',
  PREFLIGHT: 'muted',
  RUNNING: 'muted',
  PAUSED: 'muted',
  COMPLETED: 'ok',
  CANCELLED: 'muted',
  FAILED: 'error',
};

const ACTIVE_STATUSES: readonly FirstContactStatus[] = [
  'SCHEDULED',
  'PREFLIGHT',
  'RUNNING',
  'PAUSED',
];

export function isFirstContactActive(status: FirstContactStatus): boolean {
  return ACTIVE_STATUSES.includes(status);
}

export function isFirstContactTerminal(status: FirstContactStatus): boolean {
  return (
    status === 'COMPLETED' || status === 'CANCELLED' || status === 'FAILED'
  );
}

export const RECIPIENT_STATUS_LABELS: Record<RecipientQueueStatus, string> = {
  PREPARED: 'Prepared',
  ELIGIBLE: 'Eligible',
  SENDING: 'Sending',
  SENT: 'SMTP accepted',
  SKIPPED: 'Skipped',
  FAILED: 'Not delivered',
  UNCERTAIN: 'Delivery unknown',
};

export const RECIPIENT_STATUS_TONES: Record<
  RecipientQueueStatus,
  'ok' | 'error' | 'muted'
> = {
  PREPARED: 'muted',
  ELIGIBLE: 'muted',
  SENDING: 'muted',
  SENT: 'ok',
  SKIPPED: 'muted',
  FAILED: 'error',
  UNCERTAIN: 'muted',
};

/**
 * SMTP acceptance is not delivery. These hints are shown next to the status so
 * the distinction is explicit and `UNCERTAIN` is never read as success.
 */
export const RECIPIENT_STATUS_HINTS: Partial<
  Record<RecipientQueueStatus, string>
> = {
  SENT: 'The mail server accepted the message for this recipient; confirmed delivery is not available.',
  FAILED:
    'The mail server rejected the message definitively. It is never retried automatically.',
  UNCERTAIN:
    'The mail server did not confirm acceptance. The message may or may not have been delivered; it is never retried automatically.',
  SENDING: 'One SMTP exchange is in progress.',
};

export const RECIPIENT_SKIP_REASON_LABELS: Record<RecipientSkipReason, string> =
  {
    SUPPRESSED: 'suppressed by the global do-not-contact list',
    OPTED_OUT: 'opted out in previous correspondence',
    PRIOR_INBOUND: 'the company already wrote to us',
    PREVIOUSLY_CONTACTED:
      'previously contacted about the same product or a sufficiently similar subject',
    PREVIOUS_CONTACT_UNVERIFIABLE:
      'previous communication exists but could not be verified safely',
    ADDRESS_INVALID: 'the email address is not usable',
    DUPLICATE: 'duplicate of another recipient',
    ACCOUNT_UNAVAILABLE: 'the email account is unavailable',
    POLICY_BLOCKED: 'the sending policy denied this send',
    UNRESOLVED_ATTEMPT: 'an earlier delivery attempt has no confirmed outcome',
  };

export const BLOCKING_REASON_LABELS: Record<string, string> = {
  RESEARCH_NOT_COMPLETED: 'The research has not completed yet.',
  EMAIL_ACCOUNT_NOT_ASSIGNED: 'No email account is assigned to this research.',
  EMAIL_ACCOUNT_UNAVAILABLE:
    'The assigned email account is disabled or missing.',
  SMTP_NOT_VERIFIED: 'The saved SMTP configuration has not been verified.',
  COMMUNICATION_NOT_CONFIGURED:
    'The initial email subject and message are not saved.',
  QUEUE_NOT_PREPARED:
    'The recipient queue is not prepared from the current published Stage 05 run.',
  POLICY_NOT_CONFIGURED:
    'No approved jurisdiction-specific sending policy is configured, so sending is disabled.',
  EXECUTION_ACTIVE: 'A first-contact execution is already scheduled or active.',
  CONTACT_DISCOVERY_ACTIVE:
    'Contact Discovery is running; wait for it to complete before starting first contact.',
  CONTACT_DISCOVERY_INCOMPLETE:
    'A newer Contact Discovery run is incomplete. Resume it or run Contact Discovery again before starting first contact.',
  PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE:
    'The current published Contact Discovery run contains unresolved technical failures. Run Contact Discovery again before starting first contact.',
};

export const EXECUTION_FAILURE_LABELS: Record<string, string> = {
  RESEARCH_NOT_COMPLETED: 'The research has not completed.',
  COMMUNICATION_NOT_CONFIGURED: 'The initial email is not saved.',
  EMAIL_ACCOUNT_UNAVAILABLE:
    'The assigned email account is disabled or missing.',
  SMTP_NOT_VERIFIED: 'The saved SMTP configuration is not verified.',
  QUEUE_NOT_PREPARED: 'The prepared recipient queue is missing or outdated.',
  COVERAGE_NOT_ACKNOWLEDGED: 'The history coverage was not acknowledged.',
  MAILBOX_SYNC_FAILED: 'Mailbox synchronization failed.',
  HISTORY_INCOMPLETE:
    'The synchronized history is incomplete: a Sent folder is missing or its initial scan did not finish.',
  HISTORY_REBUILD_FAILED:
    'The communication-history index could not be rebuilt.',
  HISTORY_REFRESH_FAILED:
    'A mid-run history refresh failed; sending waits until it succeeds.',
  POLICY_NOT_CONFIGURED:
    'No approved jurisdiction-specific sending policy is configured.',
  POLICY_BLOCKED: 'The sending policy denied the send.',
  CONFIGURATION_CHANGED:
    'The email account or the email composition changed after the execution started.',
  SEND_INTERRUPTED:
    'A delivery attempt was interrupted and its outcome is unknown.',
};

export function blockingReasonLabel(code: string): string {
  return BLOCKING_REASON_LABELS[code] ?? code;
}

export function executionFailureLabel(code: string | null): string | null {
  if (code === null || code === '') return null;

  return EXECUTION_FAILURE_LABELS[code] ?? code;
}

export function totalRecipients(counts: FirstContactCounts): number {
  return (
    counts.PREPARED +
    counts.ELIGIBLE +
    counts.SENDING +
    counts.SENT +
    counts.SKIPPED +
    counts.FAILED +
    counts.UNCERTAIN
  );
}

export function pendingRecipients(counts: FirstContactCounts): number {
  return counts.PREPARED + counts.ELIGIBLE + counts.SENDING;
}

/**
 * Estimated completion from the next scheduled email and the remaining eligible
 * recipients, assuming the configured interval. Meaningful only while running.
 */
export function estimatedCompletion(
  execution: FirstContactExecution | null,
  counts: FirstContactCounts,
): Date | null {
  if (
    execution === null ||
    execution.status !== 'RUNNING' ||
    execution.nextSendAt === null
  ) {
    return null;
  }

  const remaining = counts.ELIGIBLE + counts.SENDING;

  if (remaining <= 0) return null;

  const anchor = new Date(execution.nextSendAt);

  if (Number.isNaN(anchor.getTime())) return null;

  return new Date(
    anchor.getTime() +
      Math.max(0, remaining - 1) * execution.intervalMinutes * 60_000,
  );
}

export function stateBlockingReasons(
  state: FirstContactState,
): readonly { readonly code: string; readonly label: string }[] {
  return state.readiness.blockingReasons
    .filter((code) => code !== 'EXECUTION_ACTIVE')
    .map((code) => ({ code, label: blockingReasonLabel(code) }));
}

export type ScheduleValidation =
  | { readonly ok: true; readonly date: Date }
  | { readonly ok: false; readonly message: string };

/**
 * Validates an explicit `YYYY-MM-DD HH:mm` value interpreted as Europe/Vilnius
 * time and returns the UTC instant that will be sent to the API.
 */
export function validateScheduleInput(
  value: string,
  now: Date = new Date(),
): ScheduleValidation {
  if (value.trim() === '') {
    return { ok: false, message: 'Choose the date and time for the start.' };
  }

  const date = parseVilniusDateTime(value);

  if (date === null) {
    return { ok: false, message: 'Enter a valid date and time.' };
  }

  if (date.getTime() <= now.getTime()) {
    return { ok: false, message: 'The scheduled start must be in the future.' };
  }

  return { ok: true, date };
}

export type StartFormValues = {
  readonly mode: FirstContactStartMode;
  readonly intervalMinutes: number;
  readonly scheduledAt: Date | null;
  readonly acknowledgeCoverage: boolean;
};

export type StartFormParse =
  | { readonly ok: true; readonly values: StartFormValues }
  | {
      readonly ok: false;
      readonly fieldErrors: Record<string, string>;
      readonly message: string;
    };

/**
 * Shared validation for the Communication-tab form. The API validates the same
 * rules again; this parse exists so the owner sees field-level messages before
 * a request is made.
 */
export function parseStartFormInput(input: {
  readonly mode: string;
  readonly intervalMinutes: string;
  readonly scheduledAt: string;
  readonly acknowledgeCoverage: boolean;
  readonly now?: Date;
}): StartFormParse {
  const fieldErrors: Record<string, string> = {};
  const mode: FirstContactStartMode =
    input.mode === 'SCHEDULED' ? 'SCHEDULED' : 'NOW';

  if (input.mode !== 'NOW' && input.mode !== 'SCHEDULED') {
    fieldErrors['mode'] = 'Choose whether to start now or schedule the start.';
  }

  const intervalMinutes = Number(input.intervalMinutes);

  if (
    !Number.isInteger(intervalMinutes) ||
    intervalMinutes < FIRST_CONTACT_INTERVAL_MIN ||
    intervalMinutes > FIRST_CONTACT_INTERVAL_MAX
  ) {
    fieldErrors['intervalMinutes'] =
      'Enter a whole number of minutes between 1 and 120.';
  }

  let scheduledAt: Date | null = null;

  if (mode === 'SCHEDULED') {
    const schedule = validateScheduleInput(input.scheduledAt, input.now);

    if (!schedule.ok) {
      fieldErrors['scheduledAt'] = schedule.message;
    } else {
      scheduledAt = schedule.date;
    }
  }

  if (!input.acknowledgeCoverage) {
    fieldErrors['acknowledgeCoverage'] =
      'Acknowledge the mailbox-history coverage before starting.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      fieldErrors,
      message: 'Check the highlighted fields.',
    };
  }

  return {
    ok: true,
    values: {
      mode,
      intervalMinutes,
      scheduledAt,
      acknowledgeCoverage: true,
    },
  };
}
