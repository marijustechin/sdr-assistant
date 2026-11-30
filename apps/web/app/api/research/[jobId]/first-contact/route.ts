import { z } from 'zod';

import { fetchWithTimeout } from '@/shared/api/http';
import { apiUrl } from '@/shared/config/env';

const jobIdSchema = z.string().min(1).max(64);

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
 * Same-origin execution state for the Communication tab.
 *
 * The API has no CORS, so the browser cannot call it directly. This read-only
 * handler forwards the validated job id and returns the upstream payload
 * unchanged; the browser parses it with the shared zod schema. It never starts,
 * pauses or otherwise mutates an execution.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ jobId: string }> },
): Promise<Response> {
  const { jobId } = await params;
  if (!jobIdSchema.safeParse(jobId).success) {
    return jsonError('Invalid research job id.', 400);
  }

  try {
    const response = await fetchWithTimeout(
      `${apiUrl}/research/${encodeURIComponent(jobId)}/first-contact`,
      { signal: request.signal, timeoutMs: 15_000 },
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
    return jsonError('Could not reach the research API.', 502);
  }
}
