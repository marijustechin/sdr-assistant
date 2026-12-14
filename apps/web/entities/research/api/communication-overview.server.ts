import 'server-only';

import { getJson, postJson } from '@/shared/api/http';
import type { ApiResult } from '@/shared/api/http';
import { apiUrl } from '@/shared/config/env';

import {
  checkAllMailboxesResponseSchema,
  communicationOverviewSchema,
  type CheckAllMailboxesResponse,
  type CommunicationOverview,
} from '../model/communication-overview';

export function fetchCommunicationOverview(): Promise<
  ApiResult<CommunicationOverview>
> {
  return getJson(
    `${apiUrl}/communication/overview`,
    communicationOverviewSchema,
  );
}

export function requestAllMailboxChecks(): Promise<
  ApiResult<CheckAllMailboxesResponse>
> {
  return postJson(
    `${apiUrl}/communication/check-mailboxes`,
    undefined,
    checkAllMailboxesResponseSchema,
  );
}
