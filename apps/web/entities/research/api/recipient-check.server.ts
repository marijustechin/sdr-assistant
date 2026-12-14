import 'server-only';

import { getJson, postJson } from '@/shared/api/http';
import type { ApiResult } from '@/shared/api/http';
import { apiUrl } from '@/shared/config/env';

import {
  recipientCheckStateSchema,
  type RecipientCheckState,
} from '../model/recipient-check';

function checkUrl(researchId: string): string {
  return `${apiUrl}/research/${encodeURIComponent(
    researchId,
  )}/first-contact/check-recipients`;
}

export function fetchRecipientCheckState(
  researchId: string,
): Promise<ApiResult<RecipientCheckState>> {
  return getJson(checkUrl(researchId), recipientCheckStateSchema);
}

export function requestRecipientCheck(
  researchId: string,
): Promise<ApiResult<RecipientCheckState>> {
  return postJson(checkUrl(researchId), undefined, recipientCheckStateSchema);
}
