import type { buildResearchRequest } from './research.request.js';

export async function executeResearch(
  request: ReturnType<typeof buildResearchRequest>,
) {
  const apiKey = process.env.CHATGPT_API_KEY;

  if (!apiKey) {
    throw new Error('CHATGPT_API_KEY is missing');
  }

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    throw new Error(
      `OpenAI API error: ${response.status} ${await response.text()}`,
    );
  }

  return response;
}
