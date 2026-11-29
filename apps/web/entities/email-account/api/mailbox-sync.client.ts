import { getJson } from '@/shared/api/http';
import type { ApiResult } from '@/shared/api/http';

import {
  mailboxSyncStatusSchema,
  type MailboxSyncStatus,
} from '../model/schema';

/**
 * Browser-side status read through the same-origin route handler. The route
 * proxies the API, so the browser never calls the API host directly and no
 * message content is involved.
 */
export function fetchMailboxSyncStatusClient(
  id: string,
): Promise<ApiResult<MailboxSyncStatus>> {
  return getJson(
    `/api/email-accounts/${encodeURIComponent(id)}/mailbox-sync`,
    mailboxSyncStatusSchema,
  );
}
