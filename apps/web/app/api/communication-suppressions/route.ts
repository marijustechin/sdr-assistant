import { fetchFirstContactSuppressions } from '@/entities/research';

export const dynamic = 'force-dynamic';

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
 * Same-origin read of the global suppression list for the recipient queue.
 *
 * The browser cannot call the API directly (no CORS). This handler is read-only
 * and never adds or removes an entry; mutations remain Server Actions.
 */
export async function GET(): Promise<Response> {
  const result = await fetchFirstContactSuppressions();

  if (!result.ok) {
    return jsonError(result.message, result.status);
  }

  return new Response(JSON.stringify(result.data), {
    status: 200,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    },
  });
}
