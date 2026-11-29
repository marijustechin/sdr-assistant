import type { EmailVerificationFailureCode } from '../email-accounts/email-connection.constants.js';
import { classifyConnectionFailure } from '../email-accounts/email-connection-errors.js';
import { MailDestinationError } from '../email-accounts/mail-destination.js';

/**
 * Safe failure vocabulary for mailbox acquisition. Verification codes are
 * reused unchanged; the additional codes describe persistence and execution
 * ownership, never a provider response.
 */
export type MailboxFailureCode =
  | EmailVerificationFailureCode
  | 'ACCOUNT_DISABLED'
  | 'ACCOUNT_NOT_FOUND'
  | 'INBOX_NOT_FOUND'
  | 'LEASE_HELD'
  | 'EXECUTION_LOST'
  | 'CONFIGURATION_CHANGED'
  | 'CURSOR_CONFLICT'
  | 'MAILBOX_SYNC_FAILED';

export class MailboxSyncError extends Error {
  constructor(
    readonly code: MailboxFailureCode,
    message: string,
  ) {
    super(message);
    this.name = 'MailboxSyncError';
  }
}

/**
 * Maps any thrown value to one safe code. Raw library or provider messages are
 * never read or stored; only the error class and stable codes are inspected.
 */
export function toMailboxFailureCode(error: unknown): MailboxFailureCode {
  if (error instanceof MailboxSyncError) return error.code;
  if (error instanceof MailDestinationError) return error.failureCode;
  return classifyConnectionFailure(error);
}
