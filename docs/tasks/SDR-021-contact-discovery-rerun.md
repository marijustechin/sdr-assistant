# SDR-021 — Contact Discovery rerun

**Status:** `DONE / HUMAN_APPROVED`

**Project:** AI SDR Assistant
**Previous milestone:** SDR-020 — DONE / HUMAN_APPROVED
**Baseline commit:** `d981248`

## 1. Context

SDR-020 corrected a Research V2 Markdown parsing defect and recovered 15
previously omitted candidates from the existing Spanish research.

Current DEV state:

| Metric | Value |
| --- | --- |
| Research candidates | 63 |
| Published Stage 05 results | 48 |
| Accepted | 45 |
| Excluded | 3 |
| PREPARED recipients | 27 |
| First-contact executions | 0 |

Research ID: `cmxomx70t0000dkswe6541yu3`

Published Stage 05 run ID: `cmxon5ge40001dksw4yut7wzk`

The SDR-020 investigation established that the current implementation prevents
a second Contact Discovery run for the same research through its canonical start
key. Existing publication and recipient reconciliation mechanisms already
support replacing published results under appropriate conditions.

## 2. Objective

Allow the owner to manually rerun the complete existing Contact Discovery
pipeline against the current persisted Research V2 candidate list without
repeating Research. Implement the smallest reliable solution using the existing
architecture.

## 3. Backend requirements

Introduce an explicit Contact Discovery rerun operation. It must:

- Create a new execution with a new run identity.
- Use the current persisted research candidates.
- Calculate a fresh input fingerprint.
- Process all current candidates through the existing pipeline.
- Preserve the previous run and its results.
- Reuse existing execution, validation, publication and recipient
  reconciliation mechanisms.
- Prevent duplicate executions caused by repeated clicks, network retries or
  concurrent requests.
- Preserve the existing automatic initial-run behaviour and idempotency.

A rerun is an intentional new execution. Existing start and resume semantics
must remain intact.

## 4. Eligibility and safeguards

Allow rerun only when:

- Research V2 is completed.
- The research contains valid candidates.
- A previous published Contact Discovery run exists.
- No Contact Discovery execution is currently active.
- No first-contact execution exists for this research.

Enforce eligibility on the server.

Prevent race conditions between rerun initiation and communication activation.
Communication must not start against an outdated recipient queue while a rerun
is active.

Use existing safeguards wherever possible.

## 5. Publication and failure behaviour

While a rerun is executing:

- Keep the previous published results available.
- Preserve existing recipients and communication settings.
- Expose execution progress through the existing mechanisms.

On successful completion:

- Publish the new run using the existing publication mechanism.
- Retain the previous run as historical data.
- Reconcile the recipient queue using existing functionality.
- Invalidate outdated recipient preflight results where applicable.

On failure:

- Preserve the previous published run and recipient queue.
- Expose the failure through existing application mechanisms.
- Allow a subsequent safe retry.

Do not delete historical Contact Discovery results.

## 6. Web UI

Add one action to the existing research interface, preferably within the
Contacts tab.

Button label: **Run Contact Discovery again**

Confirmation dialog:

```text
Run Contact Discovery again?

All 63 research candidates will be processed again.
This may incur additional API costs.

Existing results will remain available until the new run
completes successfully. The prepared recipient list will
then be updated.

[Cancel] [Run again]
```

Use the actual current candidate count dynamically.

Requirements:

- Follow existing UI conventions.
- Prevent duplicate submission.
- Display execution progress.
- Explain why the action is unavailable when blocked.
- Refresh the displayed results after completion.
- Preserve existing communication configuration.

No separate execution-history management interface is required.

## 7. Strict scope boundaries

Research V2 remains FROZEN.

Do not modify:

- Research prompts or methodology.
- Search parameters, budgets or stopping criteria.
- Research model selection.
- Lead Qualification decision rules.
- Contact Discovery prompts or search methodology.
- Contact scoring and email validation rules.
- Communication business rules or duplicate prevention.

Rerun-related consistency guards and existing queue reconciliation integration are
within scope.

Do not implement:

- Incremental candidate processing.
- Individual candidate reruns.
- Cross-run result caching.
- Additional provider integrations.
- A new execution management framework.
- Unrelated refactoring.

## 8. Additional read-only diagnostic

Before performing any real rerun, investigate the existing Spanish published
results.

Explain why 45 accepted candidates produced only 27 PREPARED recipients.

Provide a reconciliation table containing:

`Company | Qualification | Confirmed emails | Recipient status | Reason for exclusion`

Account for all 48 original results and identify the exact reasons the 18
accepted candidates did not produce prepared recipients.

Do not change qualification or recipient eligibility rules during this
investigation.

## 9. Testing

Include automated coverage for:

- Successful rerun using an updated source containing additional candidates.
- Preservation of the previous published run.
- Fresh input fingerprint generation.
- Duplicate submission prevention.
- Concurrent rerun protection.
- Rerun rejection during an active execution.
- Rerun rejection after communication execution exists.
- Communication activation protection during rerun.
- Failed rerun preserving previous results and recipients.
- Successful recipient reconciliation without duplicates.
- Preservation of communication settings.
- Existing initial execution and resume behaviour.
- Web UI confirmation, cancellation, progress and completion.

Use controlled fixtures and mocked providers for automated verification.

## 10. Real Spanish research

Do not execute the real Spanish rerun during implementation.

The owner will initiate it manually through the new Web UI after reviewing the
implementation.

Do not:

- Execute paid external API calls.
- Start new Research.
- Activate communication.
- Send emails.
- Deploy to production.

Preserve the current Spanish research and its published results throughout
development.

## 11. Verification and reporting

Follow existing repository governance and verification conventions.

Provide one canonical proof command covering the implementation.

Report:

- Implementation approach.
- Changed files.
- Execution identity and idempotency behaviour.
- Publication and failure guarantees.
- Recipient reconciliation behaviour.
- Existing Spanish 48 → 45 → 27 diagnostic reconciliation.
- Automated test results.
- UI verification.
- Remaining risks and limitations.
- Confirmation that Research V2 and provider methodologies remain unchanged.
- Confirmation that no real paid execution or communication was started.

Stop at `READY_FOR_HUMAN_REVIEW`.

Do not self-approve, commit, push or deploy before human approval.

## 12. Authorized scope and paths

API:

- `apps/api/src/modules/contact-discovery/**`
- `apps/api/src/modules/first-contact/**` — only the rerun communication
  activation guard and existing readiness/communication checks.
- `apps/api/src/modules/research-communication/**` — only the existing
  reconciliation exposure used after a successful rerun.
- `apps/api/test/**` — focused rerun, guard and reconciliation coverage.

Web:

- `apps/web/entities/research/**` — rerun operation and Stage 05 schema/types.
- `apps/web/features/track-research/**` — Contacts action, confirmation,
  progress and polling.
- `apps/web/app/api/research/[jobId]/stage05/route.ts` — previous published
  results plus rerun availability while a rerun is active.
- `apps/web/app/globals.css` — dialog presentation only, if required.
- `apps/web/e2e/**` — rendered rerun scenario and mock API support.

Documentation:

- `docs/tasks/SDR-021-contact-discovery-rerun.md`
- `docs/tasks/README.md`

No schema or migration change, no Research V2 source change, no Contact
Discovery prompt/methodology change, no communication business-rule change and
no real provider or communication execution is authorized.

## 13. Acceptance criteria

- [x] Explicit server-enforced rerun operation with a new run identity.
- [x] Rerun uses current persisted candidate list and fresh fingerprint.
- [x] Rerun eligibility and communication activation race guards enforced.
- [x] Previous publication, results and queue preserved on failure.
- [x] Successful publication retained and queue reconciled without duplicates.
- [x] Initial start/resume semantics and automatic initial-run idempotency
      preserved.
- [x] Contacts UI action, confirmation, blocking explanation, progress and
      refreshed results implemented.
- [x] Spanish 48 → 45 → 27 reconciliation documented.
- [x] Automated API/web/E2E coverage passes through the canonical proof.
- [x] No frozen methodology, real paid execution or communication changed.

## 14. Proof command

```powershell
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && npm run verify:web && npm run e2e:web
```

## 15. Implementation result

### 15.1 Approach

- Added one explicit rerun operation:
  `POST /research/:jobId/contact-discovery/rerun`, plus a read-only
  `GET /research/:jobId/contact-discovery/rerun` eligibility view for the Web
  UI. The operation creates a new `LeadQualificationRun` with a new ID,
  `trigger: MANUAL`, the current Research V2 company list and a newly calculated
  input fingerprint.
- Rerun uses a separate deterministic start key:
  `stage05:contact-discovery-v3.1-rerun:<researchId>:<idempotencyKey>`. The
  canonical initial start key remains untouched, so automatic and manual initial
  starts retain their existing idempotency.
- Server eligibility requires a completed research with valid V2 candidates, a
  previously published Contact Discovery run, no active Contact Discovery run
  (`QUEUED`/`RUNNING`) and no first-contact execution.
- Rerun creation runs in a transaction that locks the research row, rechecks the
  eligibility conditions and checks the rerun start key. First-contact
  activation uses the same research-row lock and rechecks the active Contact
  Discovery run and the latest published queue source. Concurrent duplicate
  requests therefore create at most one execution and cannot start
  communication against an outdated queue.
- Successful rerun completion continues to use the existing
  `completeAndPublish` transaction, which supersedes the previous publication
  and retains every historical run/result. After a rerun publication the
  existing `ResearchCommunicationService.prepareRecipientQueue` mechanism is
  invoked to reconcile the prepared recipients without duplicates and without
  changing account assignment, initial email or other communication settings.
- A failed rerun calls the existing failure path and does not touch the current
  publication or recipient queue. A retry uses a new idempotency key and the
  previous publication remains available until a later run succeeds.
- The Contacts Web UI keeps the previous published results visible while a
  rerun is running or failed, shows the existing execution progress, exposes one
  dynamic-count confirmation dialog and refreshes the displayed results,
  recipient queue and stale recipient-check state when the publication changes.

### 15.2 Changed files

API:

- `apps/api/src/modules/contact-discovery/contact-discovery.constants.ts`
- `apps/api/src/modules/contact-discovery/contact-discovery.controller.ts`
- `apps/api/src/modules/contact-discovery/contact-discovery.module.ts`
- `apps/api/src/modules/contact-discovery/contact-discovery.repository.ts`
- `apps/api/src/modules/contact-discovery/contact-discovery.service.ts`
- `apps/api/src/modules/first-contact/first-contact.recipient-check.service.ts`
- `apps/api/src/modules/first-contact/first-contact.service.ts`
- `apps/api/src/modules/first-contact/first-contact.types.ts`
- `apps/api/src/modules/first-contact/prisma-first-contact.store.ts`
- `apps/api/src/modules/research-communication/research-communication.module.ts`
- `apps/api/test/contact-discovery-v3/service.test.ts`
- `apps/api/test/first-contact.contact-discovery-guard.test.ts`
- `apps/api/test/first-contact.test-helpers.ts`
- `apps/api/test/research-recipient-queue.test.ts`

Web:

- `apps/web/app/api/research/[jobId]/stage05/route.ts`
- `apps/web/app/globals.css`
- `apps/web/e2e/contact-discovery-v3.spec.ts`
- `apps/web/e2e/mock-api.mjs`
- `apps/web/e2e/research-results.spec.ts`
- `apps/web/entities/research/api/contact-discovery.server.ts`
- `apps/web/entities/research/client.ts`
- `apps/web/entities/research/index.ts`
- `apps/web/entities/research/model/stage05.ts`
- `apps/web/features/track-research/api/rerun-contact-discovery-action.ts`
- `apps/web/features/track-research/model/first-contact.ts`
- `apps/web/features/track-research/model/stage05-browser.test.ts`
- `apps/web/features/track-research/model/use-stage05-contacts.ts`
- `apps/web/features/track-research/ui/research-contacts.tsx`
- `apps/web/features/track-research/ui/research-workspace.tsx`
- `apps/web/features/track-research/ui/use-recipient-check.ts`

Documentation:

- `docs/tasks/SDR-021-contact-discovery-rerun.md`
- `docs/tasks/README.md`

## 16. Spanish 48 → 45 → 27 read-only diagnostic

Read-only inspection of research `cmxomx70t0000dkswe6541yu3` and the published
run `cmxon5ge40001dksw4yut7wzk` on 2026-12-15 in DEV. No qualification or
recipient-eligibility code was changed for this diagnostic.

The published run has 48 results: 45 `ACCEPTED`, 3 `EXCLUDED`. The prepared
queue has 27 `PREPARED` recipients, all with `sourceRunId` equal to the published
run. The decisive aggregate is:

| Result group | Results | Prepared recipients |
| --- | ---: | ---: |
| `ACCEPTED` with at least one confirmed usable email | 27 | 27 |
| `ACCEPTED` with zero confirmed usable emails | 18 | 0 |
| `EXCLUDED` with zero confirmed usable emails | 1 | 0 |
| `EXCLUDED` with at least one confirmed usable email | 2 | 0 |

Every accepted candidate with at least one confirmed usable company email
produced a prepared recipient. All 18 accepted candidates without a prepared
recipient have **zero confirmed usable company email addresses**; they were
retained commercially but cannot enter the recipient queue. The three excluded
results produce no recipient because they are commercially excluded
(`INSUFFICIENT_EVIDENCE`); one of them, Isonorte Empleo, has two confirmed
emails but is still excluded before selection. No accepted candidate was dropped
by duplicate address, duplicate queue domain or own-company selection in this
data. The communication settings row had no assigned email account, no initial
email and `recipientQueueSourceRunId` equal to the published run.

Full reconciliation of all 48 original results:

| Company | Qualification | Confirmed emails | Recipient status | Reason for exclusion |
| --- | --- | ---: | --- | --- |
| Fashion Inc Ltd | ACCEPTED | 1 | PREPARED | — |
| Clothes Relief Ltd | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Chikatex | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Mil Modelitos | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Alrich | ACCEPTED | 1 | PREPARED | — |
| RopaExport | ACCEPTED | 2 | PREPARED | — |
| Ropatex Trading | ACCEPTED | 2 | PREPARED | — |
| AtraTex / Balmocotex | ACCEPTED | 2 | PREPARED | — |
| Europack / TextilesMARK | ACCEPTED | 1 | PREPARED | — |
| Hadatex | ACCEPTED | 1 | PREPARED | — |
| Ropa Usada al por Mayor — Algeciras | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Carmen Look | ACCEPTED | 1 | PREPARED | — |
| Intertex | ACCEPTED | 1 | PREPARED | — |
| Lazaartex | ACCEPTED | 1 | PREPARED | — |
| Armittex | ACCEPTED | 1 | PREPARED | — |
| Moda Toofay / Grupo Verditex | ACCEPTED | 1 | PREPARED | — |
| Textilabouz / Taieb Labouz | ACCEPTED | 1 | PREPARED | — |
| Textiles Ayman | ACCEPTED | 1 | PREPARED | — |
| Amirtex | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Abarán Textil / Textil Abarán Export | ACCEPTED | 1 | PREPARED | — |
| Ropa Forte | ACCEPTED | 1 | PREPARED | — |
| Mansana Adams Import & Export | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Insertega | ACCEPTED | 1 | PREPARED | — |
| East West Productos Textiles | ACCEPTED | 2 | PREPARED | — |
| NB Vintage Wholesale | ACCEPTED | 1 | PREPARED | — |
| Atemporal Vintage | ACCEPTED | 1 | PREPARED | — |
| Vintage4Originals | ACCEPTED | 1 | PREPARED | — |
| Vintage Wholesale Spain | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| TVW Vintage Wholesale / Terranova Vintage | ACCEPTED | 1 | PREPARED | — |
| BHD Vintage | ACCEPTED | 2 | PREPARED | — |
| Tu Proveedor Vintage | ACCEPTED | 1 | PREPARED | — |
| Mobacotex | ACCEPTED | 2 | PREPARED | — |
| TM Ropa Usada | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| A.M.K. Ouardani Recuperaciones Textiles | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Texlimca / Wippy | EXCLUDED | 2 | Not prepared | Excluded: `INSUFFICIENT_EVIDENCE` |
| Oro Afretex | ACCEPTED | 1 | PREPARED | — |
| Texalia Recycling | ACCEPTED | 1 | PREPARED | — |
| Factory 2 Hand | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Meditex Reciclaje | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Reciclados Textiles Levantina | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Continental Frip Spain | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Samytex Trading | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Kiloutlet | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Texcompany Vintage Paradise | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Textile Aberkanetex | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Textialcoy | ACCEPTED | 0 | Not prepared | No confirmed usable company email |
| Conor Original Trading | EXCLUDED | 0 | Not prepared | Excluded: `INSUFFICIENT_EVIDENCE` |
| Isonorte Empleo | EXCLUDED | 2 | Not prepared | Excluded: `INSUFFICIENT_EVIDENCE` |

## 17. Verification result

Canonical command:

```powershell
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && npm run verify:web && npm run e2e:web
```

The first proof attempt passed the API build and all API tests, then failed at
the Web lint gate because `research-workspace.tsx` had one
`react-hooks/exhaustive-deps` warning. The effect was corrected to use stable
destructured refresh callbacks and the canonical command was executed again.

Final proof result: **exit code 0**.

- API build: PASS (`prisma generate` 7.10.1 and `tsc`).
- API tests: PASS — **64 files / 577 tests passed, 5 skipped**.
- Web `verify:web`: PASS — typecheck, lint, **37 files / 293 tests**, Prettier
  format check.
- Playwright `e2e:web`: PASS — **87 tests passed**, 0 failed, 0 skipped,
  4.2 minutes.
- Whole compound command: **exit code 0**.

New focused coverage includes:

- successful rerun with an updated 3-candidate source, previous-run
  preservation, fresh fingerprint and publication;
- duplicate/concurrent same-key requests and two concurrent different-key
  requests producing one execution;
- rejection while a run is active and after a first-contact execution exists;
- server communication activation guard and `CONTACT_DISCOVERY_ACTIVE`
  readiness blocker;
- failed rerun preserving the previous publication, followed by a safe retry;
- canonical initial start/resume preservation;
- recipient reconciliation replacing a publication without duplicates while
  preserving communication settings;
- failed/unpublished queue preservation;
- rendered confirmation, cancellation, progress, previous-result availability,
  successful completion and refreshed Contacts results.

The proof uses controlled API fixtures and mocked providers. It does not run the
real Spanish research rerun, does not make paid provider calls, does not activate
communication and does not send email.

### 17.1 UI verification

The rendered Playwright scenario `contact-discovery-v3.spec.ts` verifies:

- the dynamic dialog copy using the current candidate count (2 in the fixture);
- `Cancel` closes the dialog without an execution;
- `Run again` starts the rerun, shows `Stage 05 Contact Discovery is running…`,
  processed-company progress and the progress element;
- the previous published results remain visible during the rerun;
- completion shows `Published contact discovery`, refreshes the result list and
  updates the Contacts tab count after newly published results arrive;
- the existing running fixture explains why the rerun action is disabled when
  no published result exists and a run is active.

## 18. Remaining risks and limitations

- The real Spanish rerun has not been executed. The owner must initiate it
  manually in the Web UI after review; the current 63-candidate research and
  published 48-result run remain untouched.
- Rerun recovery after an unexpected process crash still follows the existing
  Contact Discovery startup recovery, which resumes `AUTO` runs only. A manual
  rerun interrupted by a process crash may remain active until it is handled
  through the existing resume/maintenance path; the UI does not add execution
  history management. Normal failed reruns remain retryable through the new
  action.
- Post-publication queue reconciliation is invoked after the publication commit.
  If that call fails, the publication remains safe and the existing lazy
  `prepareRecipientQueue` read path reconciles on the next read; first-contact
  activation still rejects a stale queue.
- Recipient preflight invalidation is the existing conservative fingerprint
  mechanism: the publication/queue change makes the previous check stale when
  read, and the Web UI refreshes that state when the published run changes.
- The rerun idempotency guarantee across a terminal state depends on the client
  sending the same idempotency key for a network retry. The Web UI does so for
  each confirmation; the server also rejects concurrent active executions and
  reuses the start key.

## 19. Scope confirmation

- Research V2 source, prompts, schemas, parsing, model selection, search
  parameters, budgets and stopping criteria were not changed.
- Contact Discovery prompt, search methodology, scoring, validation and email
  rules were not changed.
- Lead Qualification and communication business rules, duplicate prevention,
  suppression, mailbox synchronization and send behaviour were not changed.
  Only rerun consistency guards, readiness reporting and existing reconciliation
  integration were added.
- No database schema or migration was changed. No historical Contact Discovery
  result was deleted.
- No real Spanish rerun, new Research execution, paid provider call,
  communication activation, email send, production deployment, commit or push
  occurred.

Final status: `DONE / HUMAN_APPROVED`.

## 20. Closure (2026-12-15)

The human owner accepted SDR-021 and authorized completion of the standard
closure procedure, including commit and push to `origin/main`. SDR-021 is
therefore **DONE / HUMAN_APPROVED**.

This closure adds no functionality, refactoring, research behavior, database
modification or communication execution. The implemented rerun operation, the
Spanish 48 → 45 → 27 read-only diagnostic, the verification evidence and the
known limitations in §§15–18 remain the task record. The real Spanish rerun was
not executed; the current 63-candidate research and published 48-result run
remain untouched. No real paid provider call, communication activation, email
send, production deployment or schema/migration change occurred.
