'use server';

import { revalidatePath } from 'next/cache';

import { requestRecipientCheck } from '@/entities/research';
import type { RecipientCheckState } from '@/entities/research';

export type CheckRecipientsOutcome =
  | { readonly ok: true; readonly data: RecipientCheckState }
  | { readonly ok: false; readonly message: string };

/**
 * Starts the isolated recipient preview. It uses the existing first-contact
 * readiness and eligibility mechanism but never starts an execution, sends an
 * email or changes the recipient queue.
 */
export async function checkRecipientsAction(
  researchId: string,
): Promise<CheckRecipientsOutcome> {
  const result = await requestRecipientCheck(researchId);

  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  revalidatePath(`/researches/${researchId}`);

  return { ok: true, data: result.data };
}
