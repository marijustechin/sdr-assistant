import 'server-only';

import { postJson } from '@/shared/api/http';
import type { ApiResult } from '@/shared/api/http';
import { apiUrl } from '@/shared/config/env';

import { stage05RunSchema, type Stage05Run } from '../model/stage05';

/**
 * Starts one explicit Contact Discovery rerun. The idempotency key identifies
 * one confirmation submission, so a transport retry cannot create a second
 * execution while concurrent active runs remain server-rejected.
 */
export function rerunContactDiscovery(
  jobId: string,
  idempotencyKey: string,
): Promise<ApiResult<Stage05Run>> {
  return postJson(
    `${apiUrl}/research/${encodeURIComponent(jobId)}/contact-discovery/rerun`,
    { idempotencyKey },
    stage05RunSchema,
  );
}

/**
 * Resumes an incomplete Contact Discovery run through the existing run resume
 * endpoint. The API keeps completed company results and retries only unresolved
 * work; this operation cannot publish until the run completes.
 */
export function resumeContactDiscovery(
  runId: string,
): Promise<ApiResult<Stage05Run>> {
  return postJson(
    `${apiUrl}/lead-qualification-runs/${encodeURIComponent(runId)}/resume`,
    undefined,
    stage05RunSchema,
  );
}
