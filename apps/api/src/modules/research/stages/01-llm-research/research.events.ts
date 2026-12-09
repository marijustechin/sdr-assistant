import { readResearchEvents } from './research.stream.js';

export type ResearchEventHandlers = {
  onResponseCreated?: (id: string) => Promise<void> | void;
  onSearchCount?: (count: number) => Promise<void> | void;
  /** Called for every received event; the caller may throttle persistence. */
  onHeartbeat?: () => Promise<void> | void;
};

/** A terminal provider answer that is not a successful completion. */
export class ResearchTerminalError extends Error {
  constructor(
    readonly eventType: string,
    readonly detail: string | null,
  ) {
    super(
      detail === null
        ? `Research ended: ${eventType}`
        : `Research ended: ${eventType} (${detail})`,
    );
    this.name = 'ResearchTerminalError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readDetail(event: Record<string, unknown>): string | null {
  const response = isRecord(event.response) ? event.response : null;
  const error = response !== null && isRecord(response.error) ? response.error : null;
  const incomplete =
    response !== null && isRecord(response.incomplete_details)
      ? response.incomplete_details
      : null;

  if (error !== null) {
    if (typeof error.code === 'string' && error.code.trim() !== '') {
      return error.code.trim();
    }

    if (typeof error.message === 'string' && error.message.trim() !== '') {
      return error.message.trim();
    }
  }

  if (incomplete !== null) {
    if (typeof incomplete.reason === 'string' && incomplete.reason.trim() !== '') {
      return incomplete.reason.trim();
    }
  }

  if (typeof event.code === 'string' && event.code.trim() !== '') {
    return event.code.trim();
  }

  if (typeof event.message === 'string' && event.message.trim() !== '') {
    return event.message.trim();
  }

  return null;
}

/**
 * Reads one streaming research response.
 *
 * The event semantics are unchanged from the working Research V2 process: the
 * function counts completed web-search calls and returns the complete response
 * object from `response.completed`. The optional handlers only persist facts the
 * process already observes; they do not alter the request, model or search.
 */
export async function processResearchEvents(
  response: Response,
  handlers: ResearchEventHandlers = {},
) {
  let searchCount = 0;
  let responseId: string | null = null;

  for await (const event of readResearchEvents(response)) {
    await handlers.onHeartbeat?.();

    switch (event.type) {
      case 'response.created': {
        const data = isRecord(event.response) ? event.response : null;

        if (data === null || typeof data.id !== 'string' || data.id === '') {
          throw new ResearchTerminalError(
            'response.created',
            'missing response id',
          );
        }

        responseId = data.id;

        await handlers.onResponseCreated?.(responseId);

        console.log('Research ID:', responseId);
        break;
      }

      case 'response.in_progress':
        console.log('Research in progress');
        break;

      case 'response.web_search_call.completed':
        searchCount += 1;
        console.log('Searches completed:', searchCount);
        await handlers.onSearchCount?.(searchCount);
        break;

      case 'response.completed': {
        const data = isRecord(event.response) ? event.response : null;

        if (data === null) {
          throw new ResearchTerminalError(
            'response.completed',
            'missing response object',
          );
        }

        if (responseId === null && typeof data.id === 'string') {
          responseId = data.id;
        }

        return {
          responseId,
          searchCount,
          response: data,
        };
      }

      case 'response.failed':
      case 'response.incomplete':
      case 'response.cancelled':
      case 'error':
        throw new ResearchTerminalError(event.type, readDetail(event));
    }
  }

  throw new ResearchTerminalError(
    'stream.ended',
    'stream ended without a terminal event',
  );
}
