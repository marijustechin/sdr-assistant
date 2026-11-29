import 'server-only';

import { getJson, postJson } from '@/shared/api/http';
import type { ApiResult } from '@/shared/api/http';
import { apiUrl } from '@/shared/config/env';

import {
  mailboxCheckResponseSchema,
  mailboxSyncStatusSchema,
  type MailboxCheckResponse,
  type MailboxSyncStatus,
} from '../model/schema';

/** Read-only synchronization status for one account. */
export function fetchMailboxSyncStatus(
  id: string,
): Promise<ApiResult<MailboxSyncStatus>> {
  return getJson(
    `${apiUrl}/email-accounts/${encodeURIComponent(id)}/mailbox-sync`,
    mailboxSyncStatusSchema,
  );
}

/**
 * Starts an asynchronous check and returns immediately; the API responds 202
 * with `{ status: 'STARTED' }` and the UI polls the status route.
 */
export function requestMailboxSync(
  id: string,
): Promise<ApiResult<MailboxCheckResponse>> {
  return postJson(
    `${apiUrl}/email-accounts/${encodeURIComponent(id)}/check-mail`,
    undefined,
    mailboxCheckResponseSchema,
  );
}
