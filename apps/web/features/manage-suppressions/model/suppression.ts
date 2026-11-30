import { z } from 'zod';

import type {
  SuppressionReason,
  SuppressionScope,
} from '@/entities/research/client';
import { suppressionScopeSchema } from '@/entities/research/client';

export const SUPPRESSION_SCOPE_LABELS: Record<SuppressionScope, string> = {
  EMAIL: 'Email address',
  DOMAIN: 'Company domain',
};

export const SUPPRESSION_REASON_LABELS: Record<SuppressionReason, string> = {
  OPT_OUT: 'Detected opt-out',
  MANUAL: 'Manual',
  HARD_BOUNCE: 'Hard bounce',
};

const suppressionInputSchema = z.object({
  scope: suppressionScopeSchema,
  value: z
    .string()
    .trim()
    .min(3, 'Enter an email address or a company domain.')
    .max(320, 'The value is too long.'),
  note: z.string().trim().max(500, 'The note is too long.'),
});

export type SuppressionInputParse =
  | {
      readonly ok: true;
      readonly values: {
        readonly scope: SuppressionScope;
        readonly value: string;
        readonly note: string | null;
      };
    }
  | {
      readonly ok: false;
      readonly message: string;
      readonly fieldErrors: Record<string, string>;
    };

/**
 * Validates the manual suppression form before a request is made. The API
 * normalizes the value and rejects a public mailbox-provider domain; both checks
 * remain authoritative on the server.
 */
export function parseSuppressionInput(input: {
  readonly scope: string;
  readonly value: string;
  readonly note: string;
}): SuppressionInputParse {
  const parsed = suppressionInputSchema.safeParse(input);

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};

    for (const issue of parsed.error.issues) {
      const field = issue.path[0];

      if (typeof field === 'string' && fieldErrors[field] === undefined) {
        fieldErrors[field] = issue.message;
      }
    }

    return {
      ok: false,
      message: 'Check the highlighted fields.',
      fieldErrors,
    };
  }

  return {
    ok: true,
    values: {
      scope: parsed.data.scope,
      value: parsed.data.value,
      note: parsed.data.note === '' ? null : parsed.data.note,
    },
  };
}
