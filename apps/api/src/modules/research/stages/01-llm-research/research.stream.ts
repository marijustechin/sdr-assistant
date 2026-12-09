export type ResearchEvent = {
  type: string;
  [key: string]: unknown;
};

export async function* readResearchEvents(
  response: Response,
): AsyncGenerator<ResearchEvent> {
  if (!response.body) {
    throw new Error('Response body is missing');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();

      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let boundary: RegExpExecArray | null;

      while ((boundary = /\r?\n\r?\n/.exec(buffer)) !== null) {
        const block = buffer.slice(0, boundary.index);

        buffer = buffer.slice(boundary.index + boundary[0].length);

        const data = block
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n');

        if (!data || data === '[DONE]') continue;

        const event = JSON.parse(data) as ResearchEvent;

        if (typeof event?.type !== 'string') {
          throw new TypeError('Invalid research event');
        }

        yield event;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
