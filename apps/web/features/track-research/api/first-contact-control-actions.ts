'use server';

import { revalidatePath } from 'next/cache';

import {
  cancelFirstContact,
  pauseFirstContact,
  resumeFirstContact,
  type FirstContactState,
} from '@/entities/research';

export type FirstContactControlResult =
  | { readonly ok: true; readonly state: FirstContactState }
  | { readonly ok: false; readonly message: string };

type Control = (
  researchId: string,
) => Promise<
  | { readonly ok: true; readonly data: FirstContactState }
  | { readonly ok: false; readonly message: string }
>;

async function runControl(
  researchId: string,
  control: Control,
): Promise<FirstContactControlResult> {
  const result = await control(researchId);

  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  revalidatePath(`/researches/${researchId}`);

  return { ok: true, state: result.data };
}

export async function pauseFirstContactAction(
  researchId: string,
): Promise<FirstContactControlResult> {
  return runControl(researchId, pauseFirstContact);
}

export async function resumeFirstContactAction(
  researchId: string,
): Promise<FirstContactControlResult> {
  return runControl(researchId, resumeFirstContact);
}

export async function cancelFirstContactAction(
  researchId: string,
): Promise<FirstContactControlResult> {
  return runControl(researchId, cancelFirstContact);
}
