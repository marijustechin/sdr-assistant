/**
 * Contract types of the shared LLM client.
 *
 * They used to live in the research module's `types.ts`, but the client is
 * infrastructure used by `communication-history`, `lead-qualification` and the
 * research implementation alike. Keeping the contract next to the client lets
 * those modules depend on the platform without reaching into a feature module.
 */

/** OpenAI-compatible chat answer used by both the DeepSeek and the Gemini adapter. */
export type DeepSeekResponse = {
  choices: Array<{
    message: {
      content: string;
    };
    finish_reason: string | null;
  }>;
  /** Present on OpenAI-compatible providers; null-safe because it is optional. */
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
};

export type LLMConfig = {
  model: 'deepseek-flash' | 'deepseek-v4-pro';
  max_tokens: number;
  temperature: number;
  thinking: {
    type: 'enabled' | 'disabled';
  };
};
