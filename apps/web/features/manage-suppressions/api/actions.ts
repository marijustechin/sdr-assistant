'use server';

import { revalidatePath } from 'next/cache';

import {
  addFirstContactSuppression,
  removeFirstContactSuppression,
  type FirstContactSuppression,
} from '@/entities/research';

import { parseSuppressionInput } from '../model/suppression';

export type AddSuppressionResult =
  | { readonly ok: true; readonly suppression: FirstContactSuppression }
  | {
      readonly ok: false;
      readonly message: string;
      readonly fieldErrors?: Record<string, string>;
    };

export type RemoveSuppressionResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

/**
 * Adds one manual global suppression. The API normalizes the address/domain and
 * rejects a public mailbox-provider domain; a detected opt-out is persisted by
 * the execution preflight instead. This never sends anything.
 */
export async function addSuppressionAction(input: {
  readonly scope: string;
  readonly value: string;
  readonly note: string;
}): Promise<AddSuppressionResult> {
  const parsed = parseSuppressionInput(input);

  if (!parsed.ok) {
    return {
      ok: false,
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const result = await addFirstContactSuppression({
    scope: parsed.values.scope,
    value: parsed.values.value,
    ...(parsed.values.note === null ? {} : { note: parsed.values.note }),
  });

  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  revalidatePath('/settings');

  return { ok: true, suppression: result.data };
}

export async function removeSuppressionAction(
  id: string,
): Promise<RemoveSuppressionResult> {
  const result = await removeFirstContactSuppression(id);

  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  revalidatePath('/settings');

  return { ok: true };
}
