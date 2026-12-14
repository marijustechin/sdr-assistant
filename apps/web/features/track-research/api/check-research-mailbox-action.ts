'use server';

import { requestMailboxSync } from '@/entities/email-account';

export type CheckResearchMailboxOutcome =
  | { readonly ok: true; readonly startedAt: string }
  | { readonly ok: false; readonly message: string };

/**
 * Starts the existing manual mailbox synchronization for the account assigned
 * to a research. Reply interpretation runs inside that synchronization.
 */
export async function checkResearchMailboxAction(
  accountId: string,
): Promise<CheckResearchMailboxOutcome> {
  const result = await requestMailboxSync(accountId);

  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  return { ok: true, startedAt: result.data.startedAt };
}
