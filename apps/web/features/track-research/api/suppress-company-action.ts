'use server';

import { revalidatePath } from 'next/cache';

import {
  addFirstContactSuppression,
  type FirstContactSuppression,
} from '@/entities/research';

export type SuppressCompanyResult =
  | { readonly ok: true; readonly suppression: FirstContactSuppression }
  | { readonly ok: false; readonly message: string };

/**
 * Adds a company-domain suppression from the Communication tab. This is the
 * convenient remedy for a company the owner knows must not be contacted; the
 * API normalizes the domain and rejects a public mailbox provider. It is not an
 * approval step and never sends anything.
 */
export async function suppressCompanyAction(
  researchId: string,
  domain: string,
): Promise<SuppressCompanyResult> {
  const result = await addFirstContactSuppression({
    scope: 'DOMAIN',
    value: domain,
  });

  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  revalidatePath(`/researches/${researchId}`);
  revalidatePath('/settings');

  return { ok: true, suppression: result.data };
}
