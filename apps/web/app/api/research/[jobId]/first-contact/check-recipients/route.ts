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

/** Same-origin read of the isolated recipient-check snapshot. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ jobId: string }> },
): Promise<Response> {
  const { jobId } = await params;

  if (!idSchema.safeParse(jobId).success) {
    return jsonError('Invalid research id.', 400);
  }

  try {
    const response = await fetchWithTimeout(
      `${apiUrl}/research/${encodeURIComponent(
        jobId,
      )}/first-contact/check-recipients`,
      { timeoutMs: 10_000 },
    );

    return new Response(await response.text(), {
      status: response.status,
      headers: {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      },
    });
  } catch {
    return jsonError('Could not reach the recipient-check API.', 502);
  }
}
