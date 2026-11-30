import type {
  ExecutionRecord,
  FirstContactStatus,
} from './first-contact.types.js';

export const ACTIVE_EXECUTION_STATUSES: readonly FirstContactStatus[] = [
  'SCHEDULED',
  'PREFLIGHT',
  'RUNNING',
  'PAUSED',
];

export const TERMINAL_EXECUTION_STATUSES: readonly FirstContactStatus[] = [
  'COMPLETED',
  'CANCELLED',
  'FAILED',
];

export function isActiveExecution(status: FirstContactStatus): boolean {
  return ACTIVE_EXECUTION_STATUSES.includes(status);
}

export function isTerminalExecution(status: FirstContactStatus): boolean {
  return TERMINAL_EXECUTION_STATUSES.includes(status);
}

/**
 * Whether the tick should act on this execution now. `PREFLIGHT` is always
 * listed so an interrupted preflight is resumed; the lease still decides which
 * caller owns it.
 */
export function isExecutionDue(
  execution: ExecutionRecord,
  now: Date,
): boolean {
  switch (execution.status) {
    case 'SCHEDULED':
      return execution.scheduledAt.getTime() <= now.getTime();
    case 'PREFLIGHT':
      return true;
    case 'RUNNING':
      return (
        execution.nextSendAt === null ||
        execution.nextSendAt.getTime() <= now.getTime()
      );
    default:
      return false;
  }
}

/** The durable pacing point of the next individual email. */
export function nextSendAtFrom(now: Date, intervalMinutes: number): Date {
  return new Date(now.getTime() + intervalMinutes * 60_000);
}

/**
 * Long runs re-synchronize the mailboxes and rebuild the history before the
 * next send, so a reply or a new outbound cannot be missed by an aging batch.
 */
export function needsHistoryRecheck(
  execution: ExecutionRecord,
  now: Date,
  recheckMs: number,
): boolean {
  const last =
    execution.historyRefreshedAt ??
    execution.preflightCompletedAt ??
    execution.startedAt ??
    execution.createdAt;

  return now.getTime() - last.getTime() >= recheckMs;
}

/** A paused execution resumes before or after preflight depending on progress. */
export function resumeStatusFor(
  execution: ExecutionRecord,
): 'SCHEDULED' | 'RUNNING' {
  return execution.preflightCompletedAt === null ? 'SCHEDULED' : 'RUNNING';
}
