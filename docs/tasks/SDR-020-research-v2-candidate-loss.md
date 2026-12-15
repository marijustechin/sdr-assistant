# SDR-020 — Research V2 candidate loss investigation and recovery

**Status:** `DONE / HUMAN_APPROVED`

**Project:** AI SDR Assistant
**Priority:** HIGH
**Previous milestone:** SDR-019 — DONE / HUMAN_APPROVED

## 1. Context

We have started a real commercial research campaign targeting the Spanish
second-hand clothing market.

During an independent review of the completed Research V2 output, we
discovered a discrepancy between the original LLM response and the structured
candidate list produced by our application.

Research identification:

- Product: UK Original – Unsorted Second-Hand Clothing in Bulk
- Country: Spain
- Created: 2026-12-15 13:45 Europe/Vilnius
- Job ID prefix: cmxomx70
- Model: gpt-6.2-sol
- Searches: 30
- Duration: 385221 ms
- Provider status: completed

Locate the existing research in the DEV database and use its persisted
original response as the primary investigation evidence.

## 2. Confirmed discrepancy

| Proposed relevance | Original LLM response | Parsed candidates | Missing |
| --- | --- | --- | --- |
| EXACT_PRODUCT | 2 | 2 | 0 |
| PRODUCT_CATEGORY | 44 | 29 | 15 |
| UNKNOWN | 17 | 17 | 0 |
| Total | 63 | 48 | 15 |

The entire following section was omitted from the structured candidate list:

Reuse operators and retailers with sorting or central distribution

Missing candidates:

1. Humana Fundación Pueblo para Pueblo
2. Moda re-
3. Koopera / Koopera Mediterránea
4. Formació i Treball / Botiga Amiga
5. Solidança Treball / Circular Second Hand
6. Roba Amiga
7. Arroupa
8. Retextil
9. Arropa Valencia
10. A Todo Trapo Zaragoza / Latido Verde
11. Recumadrid
12. Fundación Traperos de Emaús Navarra
13. Fundació Deixalles
14. Reciclajes Textiles Solidarios / Retexsol
15. New Percentil

The existing parser diagnostics reported:

```json
{
  "parse": {
    "tableRows": 48,
    "candidateRows": 48,
    "unreadableRows": 0
  },
  "warnings": []
}
```

The application silently lost 15 candidates while reporting successful
completion.

## 3. Initial hypothesis

The successfully parsed Markdown tables use the following header:

`| Company | Website | Country | Evidence URLs and findings | Proposed relevance |`

The missing table uses:

`| Company or operator | Website | Country | Evidence URLs and findings | Proposed relevance |`

A strict Markdown table-header recognition condition is suspected.

This is a hypothesis. Confirm the actual root cause from the implementation and
persisted evidence before introducing changes.

## 4. Objectives

### A. Root cause investigation

- Trace the original response through parsing, validation, persistence and
  candidate presentation.
- Identify exactly where and why the 15 candidates disappear.
- Explain why the existing diagnostics failed to detect the loss.
- Check whether any additional candidate information was lost during
  processing.
- Use a reproducible failing regression test to demonstrate the defect before
  fixing it.

### B. Parser correction

Implement the smallest reliable correction.

The parser must:

- Recognise structurally valid candidate tables with reasonable header
  variations.
- Support `Company` and `Company or operator`.
- Preserve company names, websites, countries, evidence URLs, proposed
  relevance and section associations.
- Process multiple candidate tables within a single response.
- Preserve existing validation and identity rules.
- Avoid interpreting unrelated Markdown tables as candidate lists.

Do not hardcode the Spanish research, its section titles, company names or
expected candidate count into production logic.

Do not introduce a new LLM call to repair Markdown parsing.

### C. Silent data loss prevention

Improve diagnostics so that candidate-like tables or rows that cannot be
processed are observable.

Account for:

- Recognised candidate tables.
- Candidate-like tables that could not be parsed.
- Candidate rows successfully processed.
- Rejected or unreadable candidate rows and their reasons.

Use existing diagnostic and warning mechanisms wherever possible.

A partially parsed response must not be presented as an entirely clean result
when candidate data loss is detectable.

Avoid unnecessary changes to the existing research lifecycle and public
contracts.

### D. Historical research audit

Perform a read-only audit of existing persisted Research V2 results in DEV.

Where original responses are available, compare existing candidate results
against the corrected parser output.

Report:

`Research | Country | Existing candidates | Reparsed candidates | Added | Removed | Changed`

Identify:

- Researches affected by the same defect.
- Other parsing discrepancies.
- Researches that cannot be reliably audited.
- Potential downstream consequences.

Do not modify historical research records during this audit.

### E. Recover the current Spanish research

Recover the missing candidates from the existing persisted original LLM
response.

Requirements:

- No new research execution.
- No new paid API calls.
- Preserve the original research identity and original LLM response.
- Preserve the existing 48 candidates and their identities.
- Recover all 15 missing candidates.
- Preserve existing downstream data and relationships.
- Ensure recovery is transactional and idempotent.
- Verify that repeating recovery produces no duplicate records or unintended
  changes.

Expected result:

```text
EXACT_PRODUCT       2
PRODUCT_CATEGORY   44
UNKNOWN            17
TOTAL              63
```

Verify the result in both the persisted data and the application UI.

If safe recovery requires destructive replacement of existing downstream data,
stop that specific recovery operation and report the dependency. Complete the
remaining investigation, implementation and verification work independently.

## 5. Regression coverage

Include automated coverage for at least:

- The actual Spanish research response or a faithful sanitised fixture.
- Multiple candidate tables with different valid company-column headers.
- Candidate tables separated by explanatory paragraphs.
- Existing supported header variations.
- Unrelated Markdown tables.
- Malformed candidate-like tables and rows.
- Candidate accounting and diagnostic warnings.
- Idempotent recovery.
- Previously supported Research V2 responses.

The Spanish regression fixture must demonstrate the transition from 48
incorrectly parsed candidates to 63 correctly parsed candidates.

Preserve the expected relevance distribution and verify candidate identities,
not only the total count.

## 6. Strict scope boundaries

Research V2 methodology remains FROZEN.

Do not modify:

- Research prompts.
- Research methodology.
- Search strategy.
- Search budgets or stopping criteria.
- Model selection or model parameters.
- SELLERS scope.
- Product identification or commercial category semantics.
- Lead Qualification decision rules.
- Contact Discovery.
- Communication business logic.

Do not:

- Restart the Spanish research.
- Start new external research.
- Automatically repair unrelated historical researches.
- Trigger Lead Qualification or Contact Discovery as part of recovery.
- Activate campaigns.
- Send emails.
- Deploy to production.

Avoid unrelated refactoring and architectural expansion.

### Authorized scope and paths

- `apps/api/src/modules/research/stages/01-llm-research/research.result.ts`
  only: candidate-table recognition and parser diagnostics.
- `apps/api/test/**`: focused regression tests and the sanitised Spanish
  research fixture.
- `apps/api/scripts/recover-research-candidates.mjs` and
  `apps/api/scripts/verify-research-recovery.mjs`: transactional, idempotent
  recovery and verification maintenance tools.
- `docs/tasks/**`: this task record and the task registry.
- Existing DEV database research `cmxomx70t0000dkswe6541yu3` only: the
  authorized recovery of its missing candidates.

No research prompt, request, model parameter, stage orchestration, Lead
Qualification, Contact Discovery, Communication business logic, frontend or
schema file was authorized or changed.

## 7. Additional diagnostic observation

For the existing Spanish research, determine whether the persisted execution
evidence explains why research completed after exactly 30 web searches.

Report any available stopping reason, configured limit or provider completion
information.

If the actual stopping reason cannot be established from available evidence,
explicitly report it as unknown.

This is an observation-only request. Do not change research behaviour.

## 8. Verification

Follow the repository's existing AGENTS.md, task governance and verification
conventions.

Provide one canonical proof command covering the task, including relevant
regression tests and existing project verification requirements.

Report:

- Exact root cause.
- Before/after evidence.
- Changed files.
- Regression test results.
- Historical audit results.
- Spanish research recovery results.
- Idempotency verification.
- UI verification.
- Remaining risks and limitations.
- Confirmation that Research V2 prompts and parameters remain unchanged.
- Confirmation that no new paid research or communication was executed.

## 9. Acceptance criteria

- [ ] Root cause demonstrated and documented.
- [ ] Original defect reproduced by an automated test.
- [ ] All 63 Spanish research candidates parsed correctly.
- [ ] All 15 missing candidates recovered in DEV.
- [ ] Existing candidates and downstream relationships preserved.
- [ ] Repeated recovery introduces no duplicates.
- [ ] Detectable candidate loss no longer passes silently.
- [ ] Historical audit completed.
- [ ] Existing functionality remains intact.
- [ ] Canonical verification passes.
- [ ] No changes to frozen research methodology.

Stop at:

`READY_FOR_HUMAN_REVIEW`

Do not self-approve or mark the task DONE.

## 10. Proof command

```powershell
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && node apps/api/scripts/recover-research-candidates.mjs recover cmxomx70t0000dkswe6541yu3 && node apps/api/scripts/verify-research-recovery.mjs cmxomx70t0000dkswe6541yu3
```

The recovery step is expected to report `status: unchanged` after the
authorized recovery. The verification step is read-only and checks the persisted
result, the published Stage 05 relationship, the running API and the rendered
research page.

## 11. Verification result

Executed on 2026-12-15 in DEV. The canonical proof command was executed once
and exited with code 0.

### 11.1 Root cause

Confirmed from the implementation and the persisted original response:

- `tableLayout` in `research.result.ts` recognised a company column only when
  the normalised header was exactly `company` or `candidate`.
- The omitted Spanish table header is `Company or operator`, so
  `layout.company` and `layout.combined` were both `-1`.
- `parseResearchCandidates` skipped that table before counting its rows or
  emitting a warning. The three recognised tables produced the persisted
  `tableRows: 48`, `candidateRows: 48`, `unreadableRows: 0`, `warnings: []`.
- The section association and all 15 rows were therefore absent from the
  structured result and UI, while the complete model text remained in
  `result.summary` and `rawResponse`.

The existing diagnostics failed because they only counted rows of recognised
candidate tables; a skipped candidate-like table was invisible. No existing
candidate field was altered: the audit showed 0 added-in-reparse field changes
for the existing 48 rows. No LLM call was added.

### 11.2 Implementation

- Extended company-header recognition to reasonable structural variations
  (`Company`, `Company name`, `Candidate`, `Operator`, `Supplier`, `Seller`,
  `Business`, `Organisation`/`Organization`, and joined forms such as
  `Company or operator` / `Company / operator`), while retaining the existing
  classification/validation and identity rules.
- Added candidate-table accounting: `parse.candidateTables` and
  `parse.unparsedCandidateTables` are additive diagnostics fields.
- Candidate-like tables that cannot be parsed now emit a warning with the
  reason, data-row count and bounded header label. Unreadable rows still
  increment `unreadableRows` and now include reason counts in the warning.
- Warnings are stored in the existing `result.warnings` array and are already
  rendered by the existing candidate view. Unrelated Markdown tables without
  candidate structure are not parsed or warned about.

### 11.3 Failing regression evidence (before the fix)

`test/research.result.sdr020.test.ts` failed 3/3 before the parser
correction: the Spanish fixture produced 48 candidates instead of 63, none of
the 15 omitted candidates were parsed, and the `Company or operator` header
produced 0 candidates. After the correction the same file passes 9/9.

### 11.4 Historical read-only audit (before recovery)

| Research | Country | Existing candidates | Reparsed candidates | Added | Removed | Changed |
| --- | --- | --- | --- | --- | --- | --- |
| `cmww8smxb0000z4swhooukamv` | Lithuania | 77 | not auditable | — | — | — |
| `cmx3683wv0000jsswd13kt82f` | Latvia | 41 | not auditable | — | — | — |
| `cmxg6qs4p0000sgsw57fqdnw1` | Latvia | 65 | 65 | 0 | 0 | 0 |
| `cmxomx70t0000dkswe6541yu3` | Spain | 48 | 63 | 15 | 0 | 0 |

The two older rows have no `rawResponse` and hold `schemaVersion: 1` final
profile results (`completedThrough: 04-company-profiling`), so they cannot be
compared to the Research V2 candidate parser. The Latvian `schemaVersion: 2`
row showed no parsing discrepancy. The Spanish row was the only affected
auditable Research V2 result; its 48 existing rows were identical to the
reparsed rows, with the entire 15-row reuse-operator table missing. Potential
downstream consequence: the already published Stage 05 run
`cmxon5ge40001dksw4yut7wzk` contains 48 results indexed 0-47 and does not
cover the 15 recovered candidates; it was not rerun (out of scope) and its
existing relationships remained valid because recovered rows were appended.

### 11.5 Spanish recovery and idempotency

Recovered research `cmxomx70t0000dkswe6541yu3` in one transaction with a
guarded compare-and-set update. The original `rawResponse` SHA-256 remained
`6310b9356f1d3e8c79024e879735b7373b4251002fc1412c762e5359913692be`;
`updatedAt` remained `2026-12-15T09:51:41.130Z`. All three non-target research
rows and the target `rawResponse` were unchanged. Existing 48 candidates kept
their original order and fields; the 15 recovered candidates were appended in
model order after them to preserve `sourceCompanyIndex`-based downstream
relationships. Post-recovery result:

```text
EXACT_PRODUCT       2
PRODUCT_CATEGORY   44
UNKNOWN            17
TOTAL              63
```

`parse`: `tableRows: 63`, `candidateRows: 63`, `unreadableRows: 0`,
`candidateTables: 4`, `unparsedCandidateTables: 0`; `warnings: []`. The
recovery command was repeated and the proof command repeated it again; both
reported `status: unchanged`, `addedCount: 0`, `targetCount: 63`, with no
duplicate rows or result-hash change. The published Stage 05 run and its 48
results were unchanged.

### 11.6 UI verification

The live API and rendered page for `cmxomx70t0000dkswe6541yu3` returned 63
candidates; the page showed `63 candidates`, all 63 candidate names and 4
section headings (including the recovered
`Reuse operators and retailers with sorting or central distribution` section).
The verification script checks the API payload against PostgreSQL and the
rendered page against the API candidate list.

Opening the research page also exercised the existing idempotent recipient
queue preparation, which created 1 `research_communication_settings` row and
27 `PREPARED` `research_recipients` rows from the already published Stage 05
run. This was a normal UI side effect of verification, not a recovery write;
no Lead Qualification, Contact Discovery, campaign, email send or paid API
call was triggered.

### 11.7 Proof command and result

Command (the only canonical proof command):

```powershell
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && node apps/api/scripts/recover-research-candidates.mjs recover cmxomx70t0000dkswe6541yu3 && node apps/api/scripts/verify-research-recovery.mjs cmxomx70t0000dkswe6541yu3
```

Result: exit code 0. API build passed (`prisma generate` 7.10.1 and `tsc`);
**63 test files passed, 566 tests passed, 5 skipped** (the five skips are the
existing optional historical-artifact checks whose raw files are not present);
recovery reported `unchanged`; verification reported 63 persisted/reparsed
candidates, the 2/44/17 distribution, matching API payload and matching UI.
Final line: `PASS: SDR-020 research candidate recovery verified`.

### 11.8 Additional diagnostic observation (§7)

No explicit stopping reason is persisted for the Spanish run. The request
contains no search-count limit (`max_tool_calls` is unset/null,
`max_output_tokens` is unset/null); the prompt states maximum duration 20
minutes and budget EUR 5 but no fixed company target. The provider response
is `status: completed`, `error: null`, `incomplete_details: null`,
`truncation: disabled`; duration was 385,221 ms (about 6.4 minutes), below the
20-minute prompt limit. Provider `tool_usage.web_search.num_requests` is 30
(the persisted `searchCount` and `result.stats.searchCount`), while the raw
output contains 32 completed `web_search_call` items (the stream-derived temp
count is 32). Why exactly 30 provider-reported searches were used cannot be
established from persisted evidence; it is reported as **unknown**. No
research behavior or stopping configuration was changed.

### 11.9 Scope confirmation

- Research V2 prompts, request parameters, model, search strategy, search
  budgets, stopping criteria, SELLERS scope, product identification,
  Lead Qualification, Contact Discovery and Communication business logic were
  not changed.
- No Spanish research restart, no new external/paid research or communication
  execution, no campaign activation, no email send and no production
  deployment occurred.
- Changed files: `apps/api/src/modules/research/stages/01-llm-research/research.result.ts`,
  `apps/api/test/research.result.test.ts`,
  `apps/api/test/research.result.sdr020.test.ts`,
  `apps/api/test/fixtures/research-v2-spanish-response.json`,
  `apps/api/scripts/recover-research-candidates.mjs`,
  `apps/api/scripts/verify-research-recovery.mjs`,
  `docs/tasks/SDR-020-research-v2-candidate-loss.md`,
  `docs/tasks/README.md`.

## 12. Remaining blockers or limitations

- Two older historical researches (`cmww8smxb0000z4swhooukamv`,
  `cmx3683wv0000jsswd13kt82f`) lack `rawResponse` and hold schema-version-1
  profile results; they cannot be reliably audited or repaired from original
  evidence.
- The published Stage 05 run for Spain still covers only the original 48
  candidates. The 15 recovered candidates have no Stage 05 results and no
  Contact Discovery was triggered.
- Opening the research UI prepared the existing recipient queue (1 settings
  row, 27 `PREPARED` recipients) from the published Stage 05 run; this is
  normal application behavior and was not undone.
- The parser correction affects future result parsing; historical repairs
  require an explicit recovery invocation by research id. Recovery tools depend
  on a completed API build for the compiled parser.

## 13. Closure (2026-12-15)

The human owner accepted SDR-020 and authorized closure and commit/push to
`origin/main`. SDR-020 is therefore **DONE / HUMAN_APPROVED**.

This closure adds no functionality, refactoring, research behavior, database
modification or communication execution. The investigation, failing-before/
passing-after evidence, historical audit, transactional Spanish recovery,
idempotency verification, UI verification and known limitations in §§11–12
remain the task record. The permanent regression fixture and recovery/
verification tooling are preserved; temporary investigation scripts and
temporary snapshot artifacts were removed.
