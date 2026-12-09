import { describe, expect, it, vi } from 'vitest';

import {
  processResearchEvents,
  ResearchTerminalError,
} from '../src/modules/research/stages/01-llm-research/research.events.js';

function sseResponse(events: readonly unknown[]): Response {
  const body = events
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join('');

  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

const COMPLETED_RESPONSE = {
  id: 'resp_1',
  status: 'completed',
  output: [],
};

describe('processResearchEvents', () => {
  it('counts completed searches, reports the id and returns the full response', async () => {
    const onResponseCreated = vi.fn();
    const onSearchCount = vi.fn();
    const onHeartbeat = vi.fn();

    const result = await processResearchEvents(
      sseResponse([
        { type: 'response.created', response: { id: 'resp_1' } },
        { type: 'response.in_progress' },
        { type: 'response.web_search_call.completed' },
        { type: 'response.web_search_call.completed' },
        { type: 'response.completed', response: COMPLETED_RESPONSE },
      ]),
      { onResponseCreated, onSearchCount, onHeartbeat },
    );

    expect(result).toEqual({
      responseId: 'resp_1',
      searchCount: 2,
      response: COMPLETED_RESPONSE,
    });
    expect(onResponseCreated).toHaveBeenCalledWith('resp_1');
    expect(onSearchCount).toHaveBeenNthCalledWith(1, 1);
    expect(onSearchCount).toHaveBeenNthCalledWith(2, 2);
    expect(onHeartbeat).toHaveBeenCalledTimes(5);
  });

  it('rejects a response.created event without an id', async () => {
    const promise = processResearchEvents(
      sseResponse([{ type: 'response.created', response: {} }]),
    );

    await expect(promise).rejects.toBeInstanceOf(ResearchTerminalError);
    await expect(promise).rejects.toMatchObject({
      eventType: 'response.created',
      detail: 'missing response id',
    });
  });

  it('reports a provider failure code without inventing a success', async () => {
    const promise = processResearchEvents(
      sseResponse([
        {
          type: 'response.failed',
          response: { error: { code: 'server_error' } },
        },
      ]),
    );

    await expect(promise).rejects.toMatchObject({
      eventType: 'response.failed',
      detail: 'server_error',
    });
  });

  it('reports an incomplete reason', async () => {
    const promise = processResearchEvents(
      sseResponse([
        {
          type: 'response.incomplete',
          response: { incomplete_details: { reason: 'max_output_tokens' } },
        },
      ]),
    );

    await expect(promise).rejects.toMatchObject({
      eventType: 'response.incomplete',
      detail: 'max_output_tokens',
    });
  });

  it('rejects a stream that ends without a terminal event', async () => {
    const promise = processResearchEvents(
      sseResponse([{ type: 'response.web_search_call.completed' }]),
    );

    await expect(promise).rejects.toMatchObject({
      eventType: 'stream.ended',
      detail: 'stream ended without a terminal event',
    });
  });
});
