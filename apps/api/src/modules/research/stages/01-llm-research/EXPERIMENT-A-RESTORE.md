# Experiment A / SOL restore — 2026-12-09

The product owner authorized restoring the original Research V2 Experiment A / SOL
configuration as the active research prompt and request.

## Canonical source

`experiments/research-v2/experiment-a-openai-api-sol/artifacts/request.json`

The restored prompt is generated from that artifact's `request_body.input`, with the
product name, description, country and commercial-category sentence replaced by DTO
values:

- `dto.name`
- `dto.description`
- `dto.country`
- `dto.commercialContext`

No other prompt text was changed. The builder appends exactly one trailing newline to
match the canonical request string.

## Archived predecessor

The prompt and request configuration active before this restore are preserved at:

`apps/api/archive/research-prompts/2026-12-09-before-experiment-a-restore/`

Those files are archival only and are not imported or compiled.

## Restored request parameters

The request builder restores the canonical parameters:

- model `gpt-6.2-sol`
- reasoning effort `high`
- `web_search` with `search_context_size: high` and live external access
- `tool_choice: required`
- `include: ["web_search_call.action.sources"]`
- `background: true`, `stream: true`, `store: true`

The two safety guards below were part of the original experiment configuration:

- `max_tool_calls: 80`
- `max_output_tokens: 50000`

**Later correction (2026-12-09):** the product owner removed both guards from the active
request builder. The current `research.request.ts` does not send `max_tool_calls` or
`max_output_tokens`, and `apps/api/test/research-experiment-a-config.test.ts` asserts
their absence. The historical canonical artifact in `experiments/` still contains them and
was not modified. No prompt text, model, tool or search setting changed.

## Runner differences from the original standalone experiment

The canonical experiment used a standalone Node runner. The application now uses the
NestJS research service and its existing SSE/event processing. The request body is the
same, but the execution mechanism differs:

| Aspect | Original standalone runner | Current application runner |
| --- | --- | --- |
| Runtime | Standalone Node ESM script | NestJS `ResearchService` |
| Request creation | Local JSON body | `buildResearchRequest()` |
| Response handling | SSE reader with explicit polling fallback | Existing `executeResearch()` + SSE event processing |
| Artifacts | `request.json`, `response.json`, `result.md`, `metrics.json`, `events.jsonl` | Existing `01-`, `02-` and `03-` research temp JSON files |
| 20-minute auto-cancel | None (20 minutes was a diagnostic milestone) | None |
| Wall-clock guard | Four-hour client guard in the experimental script | None added |
| Retries | None | None |
| Event log | Full timestamped JSONL | Existing SSE processing only; no JSONL |

No 20-minute automatic cancellation is introduced. The prompt still contains the
experiment's original "Maximum research duration: 20 minutes" sentence, but that is an
instruction to the model, not a client-side cancellation rule.

## Scope notes

- The UI label `commercialContext` is `Commercial category`. The stored/API field name
  remains `commercialContext`. The helper text is: “Describe the commercial product
  category, including relevant product types and alternatives.”
- The category definition is not hardcoded in the restored prompt; it comes from the
  DTO value.
- No paid research was run as part of this restore.
- No additional prompt optimization, research stages or refactoring was introduced.
