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
