'use server';

import { revalidatePath } from 'next/cache';

import { startFirstContact, type FirstContactState } from '@/entities/research';

import { parseStartFormInput } from '../model/first-contact';

export type StartFirstContactResult =
  | { readonly status: 'idle' }
  | { readonly status: 'started'; readonly state: FirstContactState }
  | {
      readonly status: 'error';
      readonly message: string;
      readonly fieldErrors?: Record<string, string>;
    };

/**
 * Starts or schedules one first-contact execution.
 *
 * The Europe/Vilnius wall clock is converted to a UTC ISO instant here; the API
 * sees only instants. The action validates the same rules as the form, and the
 * API validates them again. The scheduler is disabled and the default policy
 * denies the launch, so this cannot initiate real commercial sending.
 */
export async function startFirstContactAction(
  researchId: string,
  _previous: StartFirstContactResult,
  formData: FormData,
): Promise<StartFirstContactResult> {
  const parsed = parseStartFormInput({
    mode: String(formData.get('mode') ?? ''),
    intervalMinutes: String(formData.get('intervalMinutes') ?? ''),
    scheduledAt: String(formData.get('scheduledAt') ?? ''),
    acknowledgeCoverage: formData.get('acknowledgeCoverage') === 'on',
  });

  if (!parsed.ok) {
    return {
      status: 'error',
      message: parsed.message,
      fieldErrors: parsed.fieldErrors,
    };
  }

  const result = await startFirstContact(researchId, {
    mode: parsed.values.mode,
    scheduledAt: parsed.values.scheduledAt?.toISOString() ?? null,
    intervalMinutes: parsed.values.intervalMinutes,
    acknowledgeCoverage: true,
  });

  if (!result.ok) {
    return { status: 'error', message: result.message };
  }

  revalidatePath(`/researches/${researchId}`);

  return { status: 'started', state: result.data };
}
