import { z } from 'zod';

import { fetchWithTimeout } from '@/shared/api/http';
import { apiUrl } from '@/shared/config/env';

const idSchema = z.string().min(1).max(64);

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    },
  });
}

/**
 * Same-origin read of one account's mailbox synchronization status.
 *
 * The API has no CORS, so the browser polls this route. It forwards only a
 * validated account id and returns the upstream counters/cursors; no message
 * content is involved.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;

  if (!idSchema.safeParse(id).success) {
    return jsonError('Invalid email account id.', 400);
  }

  try {
    const response = await fetchWithTimeout(
      `${apiUrl}/email-accounts/${encodeURIComponent(id)}/mailbox-sync`,
      { timeoutMs: 10_000 },
    );
    const body = await response.text();

    return new Response(body, {
      status: response.status,
      headers: {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      },
    });
  } catch {
    return jsonError('Could not reach the email-account API.', 502);
  }
}
