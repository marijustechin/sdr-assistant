'use server';

import { revalidatePath } from 'next/cache';

import { removeFirstContactSuppression } from '@/entities/research';

export type UnsuppressCompanyResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

/**
 * Removes one manually created company-domain suppression from the recipient
 * list. The caller only passes an id for a `DOMAIN`/`MANUAL` entry; independent
 * email-level and opt-out entries are never passed here and remain intact.
 */
export async function unsuppressCompanyAction(
  researchId: string,
  suppressionId: string,
): Promise<UnsuppressCompanyResult> {
  const result = await removeFirstContactSuppression(suppressionId);

  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  revalidatePath(`/researches/${researchId}`);
  revalidatePath('/settings');

  return { ok: true };
}
