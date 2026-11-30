import { getJson } from '@/shared/api/http';
import type { ApiResult } from '@/shared/api/http';

import {
  firstContactStateSchema,
  firstContactSuppressionListSchema,
  type FirstContactState,
  type FirstContactSuppression,
} from '../model/first-contact';

/**
 * Polls the execution state through the same-origin route handler. The API has
 * no CORS, so browser code never calls it directly; the payload is parsed with
 * the shared schema and failures are values.
 */
export function fetchFirstContactState(
  researchId: string,
  signal?: AbortSignal,
): Promise<ApiResult<FirstContactState>> {
  return getJson(
    `/api/research/${encodeURIComponent(researchId)}/first-contact`,
    firstContactStateSchema,
    { signal },
  );
}

/** Reads the global suppression list through the same-origin read handler. */
export function fetchFirstContactSuppressions(
  signal?: AbortSignal,
): Promise<ApiResult<FirstContactSuppression[]>> {
  return getJson(
    '/api/communication-suppressions',
    firstContactSuppressionListSchema,
    { signal },
  );
}
