'use server';

import { revalidatePath } from 'next/cache';

import {
  requestAllMailboxChecks,
  type CheckAllMailboxesResponse,
} from '@/entities/research';

export type CheckAllMailboxesOutcome =
  | { readonly ok: true; readonly data: CheckAllMailboxesResponse }
  | { readonly ok: false; readonly message: string };

/**
 * Starts the existing manual mailbox synchronization for every enabled account.
 * Reply interpretation runs inside that synchronization; the Researches page
 * then polls the overview until every account is idle.
 */
export async function checkAllMailboxesAction(): Promise<CheckAllMailboxesOutcome> {
  const result = await requestAllMailboxChecks();

  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  revalidatePath('/researches');

  return { ok: true, data: result.data };
}
