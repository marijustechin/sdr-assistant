import { createHash } from 'node:crypto';

import type { MailboxAccountSnapshot } from './mailbox-sync.types.js';

/**
 * Identifies the configured mailbox independently of the account row. A change
 * to the IMAP host, port, security mode or username means the stored UID
 * cursors describe a different mailbox and must be reset; a password change
 * alone does not.
 */
export function imapFingerprint(
  account: Pick<
    MailboxAccountSnapshot,
    'imapHost' | 'imapPort' | 'imapSecurity' | 'imapUsername'
  >,
): string {
  return createHash('sha256')
    .update(
      [
        account.imapHost.trim().toLowerCase(),
        String(account.imapPort),
        account.imapSecurity,
        account.imapUsername.trim(),
      ].join('\u0000'),
    )
    .digest('hex');
}
