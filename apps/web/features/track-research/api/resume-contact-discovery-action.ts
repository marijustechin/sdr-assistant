'use server';

import { revalidatePath } from 'next/cache';

import { resumeContactDiscovery } from '@/entities/research';

export type ResumeContactDiscoveryResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

/**
 * Resumes an incomplete Contact Discovery run. Duplicate submissions are
 * fenced by the API run claim and the UI's pending guard.
 */
export async function resumeContactDiscoveryAction(
  researchId: string,
  runId: string,
): Promise<ResumeContactDiscoveryResult> {
  const result = await resumeContactDiscovery(runId);

  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  revalidatePath(`/researches/${researchId}`);

  return { ok: true };
}
