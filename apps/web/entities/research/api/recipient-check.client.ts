import { getJson } from '@/shared/api/http';
import type { ApiResult } from '@/shared/api/http';

import {
  recipientCheckStateSchema,
  type RecipientCheckState,
} from '../model/recipient-check';

/** Browser-side status read through the same-origin route handler. */
export function fetchRecipientCheckClient(
  researchId: string,
): Promise<ApiResult<RecipientCheckState>> {
  return getJson(
    `/api/research/${encodeURIComponent(
      researchId,
    )}/first-contact/check-recipients`,
    recipientCheckStateSchema,
  );
}
