export function buildResearchRequest(prompt: string, countryCode: string) {
  return {
    model: 'gpt-6.2-sol',

    reasoning: {
      effort: 'high',
    },

    tools: [
      {
        type: 'web_search',
        search_context_size: 'high',
        external_web_access: true,
        user_location: {
          type: 'approximate',
          country: countryCode,
        },
      },
    ],

    tool_choice: 'required',

    include: ['web_search_call.action.sources'],

    input: prompt,

    background: true,
    stream: true,
    store: true,
  };
}
