# SDR-022 — Contact Discovery provider rate-limit resilience

**Status:** `DONE / HUMAN_APPROVED`

**Project:** AI SDR Assistant
**Priority:** HIGH
**Previous milestone:** SDR-021 — Contact Discovery rerun
**Baseline commit:** `edb2f74`

## 1. Context

The real Spanish Contact Discovery rerun for research
`cmxomx70t0000dkswe6541yu3` produced 23 company-level technical failures, all
Firecrawl HTTP 429 rate-limit responses. The run had 63 candidates, 46 accepted,
17 excluded, 23 technical failures and 28 prepared recipients. The original run
had 48 candidates, 45 accepted, 3 excluded, 0 technical failures and 27 prepared
recipients.

Persisted diagnostics reported per-minute Firecrawl consumption of 102–171,
zero remaining requests and retry timing around 3–21 seconds. All 17 UNKNOWN
candidates were excluded through `PROCESSING_FAILED`; six PRODUCT_CATEGORY
candidates remained accepted through the trusted-classification fallback. The
application published the incomplete run, superseded the previous publication
and replaced the recipient queue. The UI did not clearly expose the technical
failures.

The original run is `cmxon5ge40001dksw4yut7wzk`. The latest published rerun is
`cmxotc9w80009h8sws9r60mbc`.

## 2. Objective

Make Contact Discovery resilient to temporary provider rate limits and prevent
technically incomplete processing from silently replacing previously published
results. Reliability takes priority over execution speed; legitimate provider
throttling may significantly extend an execution.

## 3. Required behaviour

- Handle Firecrawl HTTP 429 at the shared provider-client level, respecting
  provider retry timing, bounded fallback backoff, jitter, coordinated cooldown
  across concurrent consumers and preventive request pacing.
- Retry automatically without causing repeated Exa or LLM calls for the same
  Firecrawl retry.
- Keep execution progress and heartbeat valid while waiting.
- Distinguish temporary throttling, authentication failures, credit/quota
  failures, timeouts and permanent provider errors. Persist sanitised
  diagnostics without raw provider payloads or secrets.
- Preserve the distinction between accepted, excluded, successfully processed
  without an email and technically failed companies. An isolated failed page is
  acceptable when sufficient alternative evidence succeeded.
- Do not complete or publish a run with unresolved company-level technical
  failures. Preserve prior publication and recipient queue. Persist incomplete
  state and allow recovery through the existing resume mechanism.
- Retain successful results on resume and retry only unresolved or unprocessed
  companies without duplicate results.
- Expose actual running, waiting, incomplete, resume and completion state in the
  existing Contacts Web UI.
- Prevent duplicate resume/rerun submissions and preserve existing communication
  safeguards and communication settings.

## 4. Explicit exclusions

Research V2 remains FROZEN. Do not modify research prompts, methodology, search
strategy or budgets, research model selection, product identification, Lead
Qualification commercial decision criteria, Contact Discovery prompts, email
extraction/ownership/scoring methodology, suppression, duplicate prevention,
mailbox synchronisation or sending.

Do not introduce new providers, additional LLM recovery, generic workflow
engines, unrelated refactoring or new infrastructure. Do not run the real
Spanish rerun, make paid provider calls, modify the existing Spanish data,
activate communication, send email or deploy to production.

## 5. Authorized scope and paths

API:

- `apps/api/src/modules/platform/scrape/**` — shared Firecrawl client, retry,
  cooldown, pacing, sanitised diagnostics.
- `apps/api/src/modules/contact-discovery/**` — execution integrity, incomplete
  publication guard, resume safety, provider diagnostics and UI data.
- `apps/api/src/modules/first-contact/**` — only if existing communication
  activation safeguards require a stale/incomplete-run adjustment.
- `apps/api/src/modules/research-communication/**` — only existing queue
  reconciliation integration if required.
- `apps/api/test/**` — focused provider, runner, service, resume and regression
  coverage.
- `apps/api/.env.example` — documented provider resilience configuration.

Web:

- `apps/web/entities/research/**`
- `apps/web/features/track-research/**`
- `apps/web/app/api/research/[jobId]/stage05/route.ts`
- `apps/web/app/globals.css` only if required
- `apps/web/e2e/**`

Documentation:

- `docs/tasks/SDR-022-contact-discovery-provider-rate-limit-resilience.md`
- `docs/tasks/README.md`

No schema or migration change is planned. Any necessary schema change requires
separate justification and human authorization.

## 6. Acceptance criteria

- [x] Temporary HTTP 429 responses are handled automatically.
- [x] Concurrent Firecrawl requests respect shared cooldown.
- [x] Retries and waiting are bounded.
- [x] Provider waiting does not incorrectly trigger execution failure.
- [x] Technical failures remain distinguishable from commercial exclusions.
- [x] Technically incomplete executions cannot silently replace valid publications.
- [x] Previous published results and recipient queues remain protected.
- [x] Successful results are retained during resume.
- [x] Recovery processes unresolved candidates without unnecessary repetition.
- [x] UI communicates actual execution state.
- [x] Existing Research and Contact Discovery methodology remains unchanged.
- [x] Canonical verification passes.

## 7. Proof command

```powershell
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && npm run verify:web && npm run e2e:web
```

## 8. Investigation and confirmed root cause

The persisted Spanish evidence and the existing implementation establish two
separate defects.

### 8.1 Provider request handling

`apps/api/src/modules/platform/scrape/firecrawl.ts` sent one request through
`fetchWithTimeout` and had no HTTP 429 parsing, automatic retry, provider
timing, jitter, shared cooldown or request pacing. Every non-2xx response was
immediately converted to an error containing the raw provider response.
Contact Discovery runs up to four company workers concurrently and can issue
multiple page requests per company; each worker independently continued
issuing Firecrawl requests after another worker received a 429.

The Spanish rerun confirms the path: 23 company results have
`technicalFailure = true`, all with Firecrawl 429 errors, zero successful page
fetches and zero LLM calls. The 17 UNKNOWN companies became
`EXCLUDED / PROCESSING_FAILED`; six PRODUCT_CATEGORY companies also failed
technically but remained `ACCEPTED` through the trusted-classification
fallback. No Exa or DeepSeek failure is persisted for these companies.

### 8.2 Publication integrity

`ContactDiscoveryService.execute` previously called `completeAndPublish`
whenever all candidates produced result rows, without checking
`technicalFailureCount`. `completeAndPublish` then superseded the previous
publication and the post-publication callback reconciled the recipient queue.
The Contacts UI had no completed-run warning for technical failures. As a
result, a run with 23 unresolved company failures replaced the previous valid
publication and queue.

The existing resume mechanism could retry unresolved results, but the
publication path did not distinguish a complete run from one containing
technical failures. Provider failure text was also stored raw. The run
duration check counted legitimate provider waiting time.

## 9. Corrected provider and execution behaviour

### 9.1 Firecrawl client resilience

- A shared process-wide `FirecrawlCoordinator` serializes request admission
  across all concurrent Firecrawl consumers in the single API process. It
  enforces a shared cooldown, a configurable minimum request interval and
  jitter, so workers do not continue issuing requests during a known cooldown
  and retries do not burst at expiration.
- Every Firecrawl scrape/map request uses the same automatic retry path. Only
  HTTP 429 is retried; authentication (401/403), credit/quota (402 or explicit
  credit/quota text), timeout, network, permanent and validation failures are
  classified and are not retried.
- Provider timing is extracted from `Retry-After`, `retry_after_seconds` /
  `retryAfterSeconds` / `retry_after`, structured reset fields and textual
  `retry after` / `resets at` information. When no usable timing exists, the
  client uses bounded exponential fallback. The longest usable provider delay
  wins, jitter is added, and the final wait is clamped to the configured
  maximum.
- Retries happen inside the Firecrawl client, so a transient page retry does
  not repeat Exa searches or LLM calls.
- Firecrawl errors are sanitised: the safe status/category message is
  persisted, not raw response bodies or API keys. Company diagnostics also
  truncate provider payloads at the first raw body boundary.

Configuration in `apps/api/.env.example`:

| Setting | Default | Purpose |
| --- | ---: | --- |
| `FIRECRAWL_MAX_RETRIES` | `4` | Retry count after the initial request |
| `FIRECRAWL_RETRY_BASE_MS` | `2000` | Exponential fallback base |
| `FIRECRAWL_RETRY_MAX_MS` | `120000` | Maximum retry/cooldown delay |
| `FIRECRAWL_JITTER_MS` | `500` | Retry and pacing jitter |
| `FIRECRAWL_MIN_REQUEST_INTERVAL_MS` | `1000` | Minimum spacing between Firecrawl request starts |

The defaults are conservative operational settings, not a hardcoded
subscription plan. Every value is environment-configurable.

### 9.2 Diagnostics

Firecrawl diagnostics are persisted per result and aggregated into run
`usage`:

- request count;
- 429 response count;
- retry count;
- accumulated wait duration;
- successfully recovered requests;
- final failure categories (rate limit, authentication, credits, timeout,
  network, permanent, validation);
- current shared cooldown timestamp during execution.

The Contacts tab exposes the aggregate diagnostics and a live countdown for
the shared cooldown. The existing technical-failure count remains the
company-level unresolved-failure count.

### 9.3 Completion, publication and queue safety

- After all candidates have result rows, the service checks
  `technicalFailureCount` exactly. Zero failures completes and publishes
  through the existing mechanism. Any unresolved company failure stores
  `TECHNICAL_FAILURES_REMAIN`, marks the run `FAILED` with `incomplete = true`
  and does **not** publish, supersede the previous run or reconcile the queue.
- `completeAndPublish` also defensively rejects a publication call carrying
  technical failures.
- Historical results are never deleted. A failed/incomplete run preserves the
  previous publication and recipient queue.
- The heartbeat continues while provider waiting is in progress. Provider
  wait time is subtracted from the run-duration check, so legitimate
  throttling does not incorrectly trip the execution-duration lifecycle.
- The existing provider retry reset and progress updates persist the current
  cooldown state while workers wait.

### 9.4 Resume behaviour

- The existing resume endpoint and result store are reused.
- `resume` claims the run before returning, rejects another active run,
  rejects a running run with a live lease and rejects duplicate claims.
- Execution retains all completed results and retries only result rows marked
  technically failed, plus any genuinely unprocessed candidate. Existing
  result rows are updated in place, so no duplicate company result is
  created.
- Input-fingerprint validation remains unchanged.
- A resumed run publishes only after there are zero company-level technical
  failures; otherwise it remains incomplete and can be resumed again.

### 9.5 Web UI

The existing Contacts tab now shows:

- running progress plus the live Firecrawl cooldown countdown;
- technical diagnostics without raw provider payloads;
- `Contact Discovery incomplete` with successful/technical counts, the
  explicit statement that technical failures are not commercial exclusions,
  preservation of previous published results and **Resume processing**;
- a warning for historical published runs that still contain technical
  failures;
- the existing rerun confirmation and existing published-result display.

The incomplete and waiting states use the previous publication for display
until a valid replacement is published.

## 10. Spanish research recovery recommendation

The current Spanish run `cmxotc9w80009h8sws9r60mbc` is already `COMPLETED` and
published with 23 technical failures. Existing resume semantics reject a
completed run. Reprocessing only those 23 candidates while preserving the 40
successful results would require altering the current published run, its
result set, publication state and recipient queue. No special-purpose
historical repair mechanism was added.

**Recommendation:** use a fresh full Contact Discovery rerun through the
corrected SDR-021 rerun action after review. The corrected implementation will
process all 63 candidates, preserve the current published run and queue while
the new run is incomplete, and publish/reconcile only after a successful
completion. Do not execute this recovery automatically.

Read-only verification of the current Spanish data on 2026-12-16 confirmed:

- research `cmxomx70t0000dkswe6541yu3` is `COMPLETED`;
- the published run is `cmxotc9w80009h8sws9r60mbc` with 63 companies and 23
  technical failures;
- there are no `QUEUED`/`RUNNING` Contact Discovery runs;
- there is no first-contact execution.

The fresh-rerun eligibility preconditions are therefore satisfied. The new
first-contact guard blocks activation against the technically incomplete
current publication until a successful replacement is published, but it does
not block that rerun. No Spanish data was modified during this verification.

No real Spanish rerun, paid provider call, communication activation or email
send was performed.

## 11. Changed files

API:

- `apps/api/.env.example`
- `apps/api/src/modules/platform/scrape/firecrawl.ts`
- `apps/api/src/modules/platform/scrape/firecrawl-rate-limit.ts` (new)
- `apps/api/src/modules/contact-discovery/contact-discovery.module.ts`
- `apps/api/src/modules/contact-discovery/contact-discovery.repository.ts`
- `apps/api/src/modules/contact-discovery/contact-discovery.result.ts`
- `apps/api/src/modules/contact-discovery/contact-discovery.runner.ts`
- `apps/api/src/modules/contact-discovery/contact-discovery.service.ts`
- `apps/api/src/modules/contact-discovery/contact-discovery.types.ts`
- `apps/api/src/modules/first-contact/first-contact.contact-discovery.ts` (new)
- `apps/api/src/modules/first-contact/first-contact.recipient-check.service.ts`
- `apps/api/src/modules/first-contact/first-contact.service.ts`
- `apps/api/src/modules/first-contact/first-contact.types.ts`
- `apps/api/src/modules/first-contact/prisma-first-contact.store.ts`
- `apps/api/test/firecrawl.rate-limit.test.ts` (new)
- `apps/api/test/contact-discovery-v3/runner.test.ts`
- `apps/api/test/contact-discovery-v3/service.test.ts`
- `apps/api/test/first-contact.contact-discovery-concurrency.test.ts` (new)
- `apps/api/test/first-contact.contact-discovery-guard.test.ts`
- `apps/api/test/first-contact.test-helpers.ts`

Web:

- `apps/web/e2e/mock-api.mjs`
- `apps/web/e2e/contact-discovery-resilience.spec.ts` (new)
- `apps/web/e2e/research-first-contact.spec.ts`
- `apps/web/entities/research/api/contact-discovery.server.ts`
- `apps/web/entities/research/index.ts`
- `apps/web/entities/research/model/stage05.ts`
- `apps/web/features/track-research/api/resume-contact-discovery-action.ts` (new)
- `apps/web/features/track-research/model/first-contact.ts`
- `apps/web/features/track-research/model/first-contact.test.ts`
- `apps/web/features/track-research/model/use-stage05-contacts.ts`
- `apps/web/features/track-research/ui/research-contacts.tsx`
- `apps/web/features/track-research/ui/research-workspace.tsx`

Documentation:

- `docs/tasks/SDR-022-contact-discovery-provider-rate-limit-resilience.md`
- `docs/tasks/README.md`

## 12. Verification result

Canonical command:

```powershell
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && npm run verify:web && npm run e2e:web
```

The earlier SDR-022 proof attempts exposed two test-fixture mistakes: a retry
test configuration capped a provider-requested delay, and a new assertion used
the wrong result-field shape. Both test fixtures were corrected; no production
behavior was weakened. The final canonical run after the acceptance corrections
passed:

- API build: PASS.
- API tests: PASS — **66 files / 604 tests passed, 5 skipped (609 total)**.
- Web `verify:web`: PASS — typecheck, lint, **37 files / 293 tests**, Prettier.
- Playwright `e2e:web`: PASS — **90 tests passed**, 0 failed, 4.9 minutes.
- Entire compound command: **exit code 0**.

New coverage includes:

- 429 followed by successful retry and recovered-request diagnostics;
- provider `Retry-After` and `retry_after_seconds` timing;
- malformed/missing timing fallback;
- retry exhaustion and sanitised failure classification;
- no retry for authentication, credits or permanent errors;
- shared cooldown, jitter and non-bursting concurrent request admission;
- timeout and invalid-response classification;
- a company succeeding despite an isolated failed page;
- provider diagnostics persisted in company metadata and run usage;
- shared cooldown waiting state persisted during execution;
- technical failures remaining distinguishable from commercial exclusions;
- no completion/publication on technical failure;
- previous publication and recipient queue preservation;
- safe resume retrying unresolved companies without duplicate results;
- successful completion and publication after recovery;
- duplicate resume rejection;
- waiting, incomplete, resume and completion Web states;
- first-contact blocking for active, incomplete and technically failed Contact
  Discovery publications;
- resume rejection after first-contact communication exists;
- transactional first-contact activation versus Contact Discovery resume races;
- historical failed runs superseded by a complete current publication;
- successful companies without a confirmed email remaining completed outcomes;
- Spanish historical publication remaining eligible for a fresh rerun;
- existing SDR-020 and SDR-021 regression suites.

UI verification:

- `contact-discovery-resilience.spec.ts` verifies the waiting state with
  40-of-63 progress, Firecrawl diagnostics and a live retry countdown;
- verifies previous published results remain visible while waiting and
  incomplete;
- verifies the incomplete counts and technical-versus-commercial wording;
- verifies Resume processing transitions through running to published
  completion and refreshes the Contacts result count.
- `research-first-contact.spec.ts` verifies the new blocking reasons are shown
  and the activation controls remain disabled until the blockers clear.

The proof uses controlled provider responses, fake timers/controlled request
state and mocked Web APIs. It did not execute the real Spanish rerun, make
paid provider calls, activate communication or send email.

## 13. Remaining risks and limitations

- The Firecrawl coordinator and cooldown are process-wide. The inspected
  deployment is a single API process; a future multi-instance deployment would
  need a shared external coordination mechanism and is not implemented here.
- Automatic retry is intentionally limited to HTTP 429. Authentication,
  credit, timeout, network and permanent provider failures are classified and
  surfaced but retain existing non-retry behavior.
- Provider reset timing is parsed from headers, structured fields and textual
  reset messages. Unrecognised formats use the bounded fallback delay.
- Existing Spanish run `cmxotc9w80009h8sws9r60mbc` remains published as
  historical data with 23 technical failures. The corrected code does not
  rewrite it; a fresh full rerun is the recommended recovery.
- Run diagnostics are reconstructed from the current retained result set. A
  resumed execution records the final retry's provider diagnostics rather
  than a cumulative history of every superseded failed attempt.

## 14. Scope confirmation

- Research V2 prompts, methodology, parsing, search strategy/budgets, model
  selection and persistence were not changed.
- Contact Discovery prompts, extraction/ownership/scoring methodology and
  commercial decision rules were not changed.
- Existing trusted PRODUCT_CATEGORY / UNKNOWN technical fallback semantics
  remain unchanged; publication policy now prevents a technically incomplete
  run from replacing a valid publication.
- Suppression, duplicate prevention, mailbox synchronization, first-contact
  sending and communication settings were not changed.
- No database schema or migration was changed. No existing data was modified.
- No real Spanish rerun, paid provider call, communication activation, email
  send, production deployment, commit or push occurred.

## 15. Acceptance corrections — first-contact activation consistency

The owner required first-contact activation to depend on a technically complete,
current Contact Discovery publication, and required Contact Discovery resume to
respect the existing `FIRST_CONTACT_EXISTS` queue-freeze protection.

### 15.1 Corrected scenario matrix

| Scenario | First-contact API / Web UI | Queue selected | Recovery behavior |
| --- | --- | --- | --- |
| Previous valid publication plus newer incomplete rerun | Blocked by `CONTACT_DISCOVERY_INCOMPLETE`; readiness lists it and the start control is disabled | Previous valid published queue is retained, but not usable for activation | The incomplete run remains resumable when no first-contact execution exists; a fresh rerun remains possible |
| Current published run contains unresolved company technical failures | Blocked by `PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE`; readiness lists it and the start control is disabled | Current published queue is retained | A fresh rerun remains eligible when no first-contact execution exists; the current Spanish run remains recoverable |
| Contact Discovery queued, running, or actively resuming | Blocked by `CONTACT_DISCOVERY_ACTIVE`; readiness lists it and the start control is disabled | Previous publication queue is retained, but activation is rejected | Resume proceeds unless any first-contact execution already exists |
| Recipient queue does not match the current publication | Blocked by the existing queue readiness reason | No valid activation queue | Existing queue reconciliation and rerun recovery remain available |
| Historical failed runs superseded by a newer successful publication | Allowed when the newest run/publication is complete and the queue matches | Current successful publication queue | Old failed attempts do not permanently block activation |
| Successfully processed companies without confirmed email | Allowed; absence of an email is not a technical failure | Current publication queue | The run remains a legitimate completed outcome |
| First-contact execution exists during Contact Discovery recovery | Activation already exists; resume and rerun are rejected with `FIRST_CONTACT_EXISTS` | Frozen historical queue remains intact | Execution and recipient history are preserved; no deletion or unfreezing is introduced |

### 15.2 Implementation changes

- Added the shared first-contact Contact Discovery activation helper
  `first-contact.contact-discovery.ts`. It treats the active run, the newest
  run/publication mismatch and published technical-failure count as distinct
  blockers.
- Extended the first-contact launch context with the newest Contact Discovery
  run and the current publication's technical-failure count.
- Applied the blocker helper in API readiness and server-side `start`
  validation.
- Rechecked the same conditions, plus latest-publication/queue match, inside
  the first-contact execution transaction under the existing research-row lock.
- Added clear readiness reason codes:
  - `CONTACT_DISCOVERY_INCOMPLETE`;
  - `PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE`;
  - existing `CONTACT_DISCOVERY_ACTIVE`.
- Added recipient-check and Web UI labels for the new reasons. The existing
  start control remains disabled whenever any readiness blocker is present.
- Added the `FIRST_CONTACT_EXISTS` guard to Contact Discovery resume, matching
  rerun semantics and the permanent recipient-queue freeze policy.
- Changed `claimRun` to run inside a transaction that takes the same research
  row `FOR UPDATE` lock as first-contact activation and rerun creation. It
  rechecks first-contact existence, another active run, run status and lease
  before claiming.
- Rechecked placement of the first-contact transaction fence for both new and
  reset executions. No execution deletion, queue unfreezing or alternative
  publication-selection mechanism was added.
- Historical failed attempts are ignored when a newer successful publication is
  current; only the newest run and the current publication participate in the
  guard.
- The successful-completion rule remains company-level
  `technicalFailureCount = 0`; successfully processed companies without a
  confirmed email are still completed outcomes rather than technical failures.

### 15.3 Regression coverage

The acceptance corrections add focused coverage for:

- previous valid publication plus newer incomplete rerun;
- historical published run with technical failures remaining rerun-eligible;
- active resumed execution blocking first-contact activation;
- resume rejected after any first-contact execution exists;
- concurrent first-contact activation and resume claims, in both orderings,
  using the real Prisma store transaction code and a shared serialized
  transaction fake;
- first-contact transaction rechecks for newer incomplete runs and published
  technical failures;
- successful recovery publication plus queue match restoring readiness;
- historical failed attempts superseded by a successful publication;
- successfully processed companies without confirmed email;
- Spanish historical publication remaining eligible for a fresh rerun;
- Web activation controls and all three Contact Discovery blocking reasons.

### 15.4 Read-only Spanish evidence

On 2026-12-16 the current Spanish research remained:

- `COMPLETED`;
- with a published 63-company run containing 23 technical failures;
- with no active Contact Discovery runs;
- with no first-contact execution.

The recommended fresh rerun therefore remains eligible. No Spanish data,
campaign, recipient, execution or queue state was changed.

## 16. Closure (2026-12-16)

The human owner accepted SDR-022 and authorized the standard closure
procedure, including commit and push to `origin/main`, and verification that
the corrected implementation is running in DEV. SDR-022 is therefore
**DONE / HUMAN_APPROVED**.

This closure records both accepted parts of the task:

- provider-level Firecrawl rate-limit resilience, shared cooldown/backoff and
  request pacing, sanitised diagnostics, execution/publication integrity,
  safe resume and Web state handling; and
- the additional first-contact activation safeguards requiring a technically
  complete current Contact Discovery publication, the `FIRST_CONTACT_EXISTS`
  resume guard, and transactional serialization of resume claims with
  first-contact activation.

The verification evidence in §§12 and 15 remains the task record. No Spanish
Contact Discovery rerun, paid provider call, communication activation, email
send, production deployment, schema/migration change or additional
implementation was performed during closure. The current Spanish research and
its historical published run remain untouched and eligible for a future fresh
rerun after the earlier read-only verification.

Final status: `DONE / HUMAN_APPROVED`.
