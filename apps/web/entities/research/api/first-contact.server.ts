import 'server-only';

import { deleteJson, getJson, postJson } from '@/shared/api/http';
import type { ApiResult } from '@/shared/api/http';
import { apiUrl } from '@/shared/config/env';

import {
  firstContactStateSchema,
  firstContactSuppressionListSchema,
  firstContactSuppressionSchema,
  removeSuppressionResultSchema,
  type FirstContactState,
  type FirstContactSuppression,
  type StartFirstContactRequest,
  type SuppressionScope,
} from '../model/first-contact';

function firstContactUrl(jobId: string): string {
  return `${apiUrl}/research/${encodeURIComponent(jobId)}/first-contact`;
}

export function fetchFirstContactState(
  jobId: string,
): Promise<ApiResult<FirstContactState>> {
  return getJson(firstContactUrl(jobId), firstContactStateSchema);
}

/**
 * Starts now or schedules one execution. The scheduled instant is already a UTC
 * ISO string; the form converts the Europe/Vilnius wall clock first. Starting
 * only persists state — the scheduler stays disabled and the default policy gate
 * denies the launch.
 */
export function startFirstContact(
  jobId: string,
  input: StartFirstContactRequest,
): Promise<ApiResult<FirstContactState>> {
  return postJson(
    `${firstContactUrl(jobId)}/start`,
    {
      mode: input.mode,
      ...(input.scheduledAt === null ? {} : { scheduledAt: input.scheduledAt }),
      intervalMinutes: input.intervalMinutes,
      acknowledgeCoverage: input.acknowledgeCoverage,
    },
    firstContactStateSchema,
  );
}

export function pauseFirstContact(
  jobId: string,
): Promise<ApiResult<FirstContactState>> {
  return postJson(
    `${firstContactUrl(jobId)}/pause`,
    undefined,
    firstContactStateSchema,
  );
}

export function resumeFirstContact(
  jobId: string,
): Promise<ApiResult<FirstContactState>> {
  return postJson(
    `${firstContactUrl(jobId)}/resume`,
    undefined,
    firstContactStateSchema,
  );
}

export function cancelFirstContact(
  jobId: string,
): Promise<ApiResult<FirstContactState>> {
  return postJson(
    `${firstContactUrl(jobId)}/cancel`,
    undefined,
    firstContactStateSchema,
  );
}

export function fetchFirstContactSuppressions(): Promise<
  ApiResult<FirstContactSuppression[]>
> {
  return getJson(
    `${apiUrl}/communication-suppressions`,
    firstContactSuppressionListSchema,
  );
}

export function addFirstContactSuppression(input: {
  readonly scope: SuppressionScope;
  readonly value: string;
  readonly note?: string;
}): Promise<ApiResult<FirstContactSuppression>> {
  return postJson(
    `${apiUrl}/communication-suppressions`,
    input,
    firstContactSuppressionSchema,
  );
}

export function removeFirstContactSuppression(
  id: string,
): Promise<ApiResult<{ removed: boolean }>> {
  return deleteJson(
    `${apiUrl}/communication-suppressions/${encodeURIComponent(id)}`,
    removeSuppressionResultSchema,
  );
}
