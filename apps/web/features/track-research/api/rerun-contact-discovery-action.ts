'use server';

import { revalidatePath } from 'next/cache';

import { rerunContactDiscovery } from '@/entities/research';

export type RerunContactDiscoveryResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

/**
 * Starts one explicit Contact Discovery rerun for the owner's confirmation.
 * The API enforces eligibility, the active-run fence and idempotency.
 */
export async function rerunContactDiscoveryAction(
  researchId: string,
  idempotencyKey: string,
): Promise<RerunContactDiscoveryResult> {
  const result = await rerunContactDiscovery(researchId, idempotencyKey);

  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  revalidatePath(`/researches/${researchId}`);

  return { ok: true };
}
