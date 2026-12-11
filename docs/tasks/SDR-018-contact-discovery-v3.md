# SDR-018 — Contact Discovery V3

## 1. Task ID and status

`SDR-018` — `DONE / HUMAN_APPROVED` (2026-12-11). Authorized by the human
owner on 2026-12-11 after the simple 15-company experiment and the technical
plan were accepted. This task replaces the archived Lead Qualification/Contact
Discovery V1/V2 implementation for new runs. Research V2 stays unchanged except
for the single post-completion launch hook. The 65-candidate acceptance pilot and
the V3.1 reprocessing run were separately authorized and executed; no live
Ubuntu database migration, production deployment or email sending was authorized
or performed. The full canonical proof passed on 2026-12-11 (§8, §12.5).

## 2. Objective

Create one small Contact Discovery module that turns a saved Research V2
company list into up to three source-backed, semantically attributed company
email addresses per company, and feeds the existing Communication queue only
with confirmed addresses. The module must:

1. use the successful 15-company experiment as the methodology (Firecrawl pages,
   optional Exa supplement, DeepSeek Flash assessment, programmatic grounding);
2. archive the old Contact Discovery V1/V2 and Lead Qualification implementation
   without deleting historical data;
3. keep the existing `lead_qualification_runs` / `lead_qualification_results`
   storage contract and the existing Contacts UI, rather than adding a parallel
   run/result model and a second UI;
4. trust `EXACT_PRODUCT` and `PRODUCT_CATEGORY` except for clear, evidence-based
   commercial mismatches; never turn a provider failure into a commercial
   rejection;
5. let the LLM make the semantic ownership assessment; the program only proves
   that the email, source URL and quote exist;
6. not require two independent sources for a catalogue contact when the contact
   is clearly assigned to the subject company; perform an additional check only
   when ownership is uncertain;
7. store unconfirmed addresses but never make them send-eligible;
8. not collect telephone numbers, physical addresses, registration codes or VAT
   codes;
9. preserve every Communication safeguard and make the SDR-016/SDR-017 pilot
   results ineligible for new sending;
10. start automatically after a successful Research V2 completion, once per
    research and version.

## 3. Authorized scope and paths

API:

- `apps/api/src/modules/contact-discovery/**` (new module)
- `apps/api/archive/contact-discovery-v2/**` (archived old module and tests)
- removal of `apps/api/src/modules/lead-qualification/**` from the active tree
- `apps/api/src/app.module.ts`
- `apps/api/src/modules/research/research.module.ts`
- `apps/api/src/modules/research/research.service.ts` (post-completion hook only)
- `apps/api/src/modules/first-contact/communication-validation.ts`
- `apps/api/test/**` (new focused tests, updated fixtures, archived old tests)

Web test configuration (authorized 2026-12-11 to remove the port collision):

- `apps/web/playwright.config.ts` — dedicated SDR ports `3200`/`4200`, no
  existing-server reuse, mandatory port guard;
- `apps/web/e2e/assert-port-free.mjs` — refuses a port owned by another process;
- `apps/web/e2e/mock-api.mjs` and `apps/web/e2e/*.spec.ts` — port and V3
  Contacts fixture updates;
- `apps/web/e2e/contact-discovery-v3.spec.ts` — V3 Contacts rendering proof.

Documentation:

- `docs/tasks/SDR-018-contact-discovery-v3.md` (this document)
- `docs/tasks/SDR-017-contact-discovery-v2.md` (superseded status)
- `docs/tasks/README.md`

No production UI or application behavior was changed: the existing Contacts tab
is reused through the existing published-result contract.

## 4. Explicit exclusions

- No Research V2 prompt, model, request parameter, parser, `result` or
  `rawResponse` change. Only the post-completion hook changes.
- No new Prisma model, column, index or migration. The FK analysis in §5.1
  concludes that the existing run/result tables are the simplest correct
  storage contract.
- No live database migration or deployment, including the Ubuntu database.
- No real 65-candidate pilot, no paid Firecrawl/Exa/DeepSeek call.
- No production publication, no queue preparation, no first-contact execution,
  no email/SMTP/IMAP operation and no sending.
- No new top-level UI, screen, queue, worker, crawler or dependency.
- No mandatory manual review queue.
- No hardcoded countries, domains, companies, products or business-specific
  rules.
- No changes to `AGENTS.md`, `PRODUCT.md`, approved methodology or unrelated
  modules.
- No commit or push.

## 5. Design decisions

### 5.1 Database structure: reuse the existing run/result tables

Before choosing a new schema, the existing `research_recipients` references were
checked:

- `ResearchRecipient.sourceRunId` and `sourceResultId` are plain `String`
  columns in `apps/api/prisma/schema.prisma`; they are **not** foreign keys.
- The migration `20261127220000_add_research_recipients` adds only the
  `researchId` foreign key. There is no FK to
  `lead_qualification_runs`/`lead_qualification_results`.
- A read-only PostgreSQL check on 2026-12-11 confirmed exactly two constraints
  on `research_recipients`: the primary key and
  `research_recipients_researchId_fkey`; `sourceRunId` and `sourceResultId` are
  both `text`. The live database held 7 runs, 376 results and 182 recipient rows
  before implementation; no row was written or changed by this task.
- The columns are intentionally provenance strings so a delivered queue row can
  survive a later publication and so history is not deleted by a run/result
  cascade.

Therefore the simplest technically correct choice is to keep writing the new
run and results to the existing `lead_qualification_runs` and
`lead_qualification_results` tables with `qualificationVersion =
contact-discovery-v3` and validation contract `3`. This:

- keeps `research_recipients.sourceRunId` / `sourceResultId` pointing at exactly
  one known table, without a polymorphic or nullable dual reference;
- leaves every historical V1/V2 row, queue row and first-contact history intact;
- keeps the existing queue preparation, publication, freshness and first-contact
  source checks working;
- requires **no migration at all**.

A separate `contact_discovery_runs/results` pair would either need a second
recipient reference model or a dual-read adapter for old queues; that is more
complex without a demonstrated need. The table names remain historical, but the
stored version and contract clearly separate V3 from old rows.

### 5.2 New module and archive

The new module lives under `apps/api/src/modules/contact-discovery/`:

- `contact-discovery.module.ts` — Nest wiring and platform clients;
- `contact-discovery.controller.ts` — V3 manual start plus the existing
  publish/read paths used by the Contacts tab;
- `contact-discovery.service.ts` — canonical start, lease, execution, resume,
  publication and result views;
- `contact-discovery.runner.ts` — the per-company experiment pipeline;
- `contact-discovery.prompt.ts` — one bounded DeepSeek Flash prompt;
- `contact-discovery.validator.ts` — parse and ground the model answer;
- `contact-discovery.source.ts` — Research V2 input parsing and fingerprint;
- `contact-discovery.result.ts` — result decision, metadata projection and the
  three derived status axes;
- `contact-discovery.repository.ts` — Prisma access to the existing tables;
- `contact-discovery.automation.ts` — Research completion launch and recovery;
- `contact-discovery.constants.ts` — versions, canonical key and configurable
  call limits;
- `contact-discovery.types.ts` — module-local types.

The old `apps/api/src/modules/lead-qualification/` tree and its tests were moved
to `apps/api/archive/contact-discovery-v2/` with a README. The archive is
outside `src` and is not compiled or imported. The old database rows are not
moved or modified.

### 5.3 Methodology

For every Research V2 company:

1. Use the saved company name, website, country, Research classification,
   evidence URLs, the matching Research summary line and the product context.
2. Read the known website with Firecrawl, follow up to three same-site contact
   or about links, and preserve email mentions even when long page text is
   truncated.
3. Send one bounded DeepSeek Flash request with the pages and the semantic task.
   The model returns `commercialFit`, a reason, and up to three contacts with
   email, kind, optional person/role, source URL, exact quote, `sourceType` and
   `belongsToCompany`.
4. Validate the answer programmatically: valid email, address present in a
   supplied page, quote present in that page, at most three contacts, no
   automated mailboxes, no invented address.
5. Ownership is the model's semantic assessment. The program does not infer
   ownership from the mere presence of an email and a quote.
6. If there are no contacts and the fit is not a mismatch, or if all contacts are
   uncertain, perform one supplementary Exa/Firecrawl pass (known domain,
   Research evidence URLs, company + target country) and at most one second
   model call with the new pages.
7. A contact with `belongsToCompany=yes` is `confirmed` and may enter the
   Communication queue. A catalogue contact is not rejected merely because the
   page is a catalogue; a clear company-specific card/quote is sufficient. An
   uncertain contact is stored with `confirmed=false` and is never sendable.
8. `EXACT_PRODUCT` / `PRODUCT_CATEGORY` stay commercially qualified unless the
   model gives a clear reason and the evidence supports a mismatch. An UNKNOWN
   candidate needs a positive `fit`; otherwise it is unverified, not silently
   rejected. Provider errors become technical failures and never change an
   established commercial fit.
9. No telephone, address, registration or VAT extraction; contact person/role
   is stored only on the email record it belongs to.

Every call cap is configuration, not methodology: scrapes, Exa queries, model
calls, page count, prompt size, concurrency, duration and lease are read from
`CONTACT_DISCOVERY_MAX_SCRAPES_PER_COMPANY`,
`CONTACT_DISCOVERY_MAX_EXA_PER_COMPANY`,
`CONTACT_DISCOVERY_MAX_LLM_PER_COMPANY`,
`CONTACT_DISCOVERY_MAX_PAGES_PER_PROMPT`,
`CONTACT_DISCOVERY_MAX_PROMPT_CHARS_PER_COMPANY`,
`CONTACT_DISCOVERY_CONCURRENCY`, `CONTACT_DISCOVERY_MAX_COMPANIES_PER_RUN`,
`CONTACT_DISCOVERY_RUN_DURATION_MS`, `CONTACT_DISCOVERY_LEASE_MS` and
`CONTACT_DISCOVERY_HEARTBEAT_MS`, with the experiment defaults (5 scrapes,
2 Exa queries and 2 model calls per company).

### 5.4 Communication integration and safeguards

- New runs use version `contact-discovery-v3`, canonical start key
  `stage05:contact-discovery-v3:<researchId>`, policy
  `contact-discovery-v3-policy-v1`, prompt `contact-discovery-v3-prompt-v1` and
  validation contract `3`.
- `first-contact/communication-validation.ts` accepts only
  `contact-discovery-v3`; its usable set requires `confirmed: true`,
  `ownership: usable` and at least one source with a non-empty URL and quote.
- Historical SDR-016/SDR-017 runs and their 59-recipient queue remain readable,
  but can never pass the gate (`QUEUE_SOURCE_UNVALIDATED` / `QUEUE_STALE`).
- The existing explicit first-contact start, scheduler opt-in, queue freeze,
  source freshness, per-recipient validation, suppression and sending guards are
  unchanged.
- The existing Contacts tab is reused: V3 results provide the same
  `metadata.contactDiscovery` shape with `emails[].ownership`, sources and
  employee fields; confirmed contacts appear as usable, unconfirmed ones as
  uncertain/invisible. No new screen is designed.

### 5.5 Automatic launch

`research.service.ts` still writes the same pending marker after a completed
Research V2 result and calls one automation service. The new
`ContactDiscoveryAutomationService` creates one V3 run per research/version,
clears the marker, starts execution, recovers pending V2 researches after
startup and resumes only V3 active runs. A 60-second sweep rechecks a persisted
pending marker; no research is re-run.

## 6. Implementation summary

- New `contact-discovery` module with the experiment pipeline, prompt, grounding,
  result projection, status axes, Prisma store, controller and automation.
- Old Lead Qualification/Contact Discovery V1/V2 code and tests archived under
  `apps/api/archive/contact-discovery-v2/`.
- App module, Research module and Research completion hook point to the new
  module.
- Communication gate allows only V3 confirmed, grounded addresses; old queues
  remain blocked.
- Old tests removed from the active suite; new focused tests cover runner,
  grounding, catalogue attribution, uncertain confirmation, technical failure,
  classification trust, result projection, run lifecycle, auto-launch,
  configuration, historical V2 readability and the communication gate.
- Web test configuration uses dedicated SDR ports and a port guard; the
  existing Contacts UI is covered by a V3 rendering scenario.
- No production UI change and no Prisma change.

## 7. Proof command

```text
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && npm run verify:web && npm run e2e:web
```

The web gates are included because the new module's result projection is
consumed by the existing Contacts UI. The authorized test-configuration
correction moved Playwright to dedicated SDR ports and added a guard that refuses
to start on a port owned by another process.

## 8. Verification result

Executed on 2026-12-11 with the canonical command in §7. **Whole command exit
code: 0.**

- API build — **PASS**: `prisma generate` 7.10.1 and `tsc` exited 0.
- API tests — **PASS**: **54 files / 512 tests** passed, 0 failed, 0 skipped.
- Web `verify:web` — **PASS**: typecheck, lint, **35 files / 284 tests**, and
  Prettier format check.
- Playwright `e2e:web` — **PASS**: **81 tests passed, 0 failed, 0 skipped**
  (5.1 minutes), including the new V3 Contacts scenario.
- Compound canonical command — **exit code 0**.

### Playwright port isolation

The previous gate failure was an environment collision, not a code failure:
another project's Docker container (`bigsale-web-1`) published port `3100`, and
Playwright's `reuseExistingServer` adopted it as the SDR web server. The
authorized minimal test-configuration correction:

- uses dedicated SDR ports **3200** (web) and **4200** (mock API);
- sets `reuseExistingServer: false` for both servers;
- runs `e2e/assert-port-free.mjs` before either server command; the guard binds
  both `127.0.0.1` and `::1`, prints the conflict and exits non-zero instead of
  allowing a foreign application to satisfy the readiness URL;
- confirms the guard behaviour: `3200` is accepted, while `3100` is rejected with
  `EADDRINUSE` and the explicit message that another application cannot be used
  as the SDR test server.

The BigSale container was not stopped and no other project's environment was
changed.

### Additional confirmations

- **SDR-016/SDR-017 history:** `test/contact-discovery-v3/service.test.ts` reads a
  historical `contact-discovery-v2.1` published run through the new read path,
  sees its result and company, and asserts `communicationReady=false` with
  `SOURCE_VERSION_NOT_VALIDATED`. `test/first-contact/communication-validation.test.ts`
  blocks both `contact-discovery-v2.1` and `contact-discovery-v2` at the queue
  gate. Historical rows therefore remain readable but cannot be sent.
- **Contacts UI:** `e2e/contact-discovery-v3.spec.ts` opens the existing Contacts
  tab for a V3 run, sees the V3 company and its confirmed address, and verifies
  that the unconfirmed address is not rendered. No new screen was introduced.
- **Communication safeguards:** the archived tests were the old Lead
  Qualification/Contact Discovery internals, not the Communication safeguards.
  The archive contains only `contact-discovery*`, `lead-qualification*` and the
  old Stage 05 repository test; no `first-contact*`, `research-recipient-queue`,
  `research-communication`, `communication-history`, `communication-semantic` or
  settings test was archived. The active safeguard suites remain and passed in
  this proof:
  `test/first-contact/communication-validation.test.ts` (7),
  `test/research-recipient-queue.test.ts` (27),
  `test/first-contact.lifecycle.test.ts` (15),
  `test/first-contact.preflight.test.ts` (13),
  `test/first-contact.send.test.ts` (22),
  `test/first-contact.queue-lock.test.ts` (4),
  `test/first-contact.concurrency.test.ts` (4),
  `test/first-contact.scheduler.test.ts` (6),
  `test/first-contact.sending-policy.test.ts` (6),
  `test/first-contact.start-modes.test.ts` (2),
  `test/first-contact.controller.test.ts` (7),
  `test/research-communication.test.ts` (21) and `test/settings.test.ts` (10).
  The unvalidated queue, source-freshness, queue-freeze, per-recipient,
  suppression and explicit-start safeguards are all exercised by these active
  tests.

New focused coverage:

- `test/contact-discovery-v3/runner.test.ts`: first-party grounding, catalogue
  contact without a second source, uncertain-ownership supplement, unconfirmed
  storage, provider failure separation, three-contact cap, invented/unsupported
  contact rejection.
- `test/contact-discovery-v3/result.test.ts`: EXACT/PRODUCT_CATEGORY trust,
  evidence-backed mismatch, technical failure on trusted and UNKNOWN candidates,
  no-contact qualification, confirmed send-readiness, historical V2
  ineligibility, and empty phone/address/registration/VAT payloads.
- `test/contact-discovery-v3/service.test.ts`: canonical start key, duplicate
  start, full run/publication, result projection, technical failure continuation
  and historical V2 read/ineligibility.
- `test/contact-discovery-v3/automation.test.ts`: automatic launch, pending V2
  recovery and V3-only active-run recovery.
- `test/contact-discovery-v3/constants.test.ts`: configurable caps, defaults and
  the V3-only wire version.
- `test/first-contact/communication-validation.test.ts`: V3 confirmed/grounded
  queue acceptance; unconfirmed, unsuitable, ungrounded and historical versions
  blocked.
- `test/research-recipient-queue.test.ts` and `first-contact` fixtures updated to
  the V3 contract.
- `e2e/contact-discovery-v3.spec.ts`: the existing Contacts tab renders a V3 run
  and hides an unconfirmed address.

What the proof establishes: the new module compiles, its synthetic behaviour and
historical read path are covered, the complete existing API and web suites remain
green, the browser-rendered Contacts tab displays V3 results, and the
Communication contract accepts only grounded V3 contacts. It does **not**
establish the real-provider pipeline, the 65-company pilot or live queue
preparation.

## 9. Remaining limitations or blockers

- The real 65-candidate pilot is not authorized and has not been executed.
- No migration, live database deployment, production publication or queue
  preparation was performed.
- No real provider call was made by this task; tests use synthetic pages,
  synthetic model answers and injected clients.
- The model's semantic attribution is validated only by source/quote grounding;
  the audited pilot must measure real precision. A clear but wrong model claim
  remains possible.
- The Firecrawl `.env` key is still the known placeholder; a real pilot needs a
  valid key in the process environment. This task does not change configuration.
- Historical V2 rows are readable through the new read paths but frozen as
  non-validated; no attempt is made to repair or reclassify them.
- The Playwright suite fails closed if ports `3200`/`4200` are occupied; it never
  reuses a foreign server. A future port conflict requires choosing new
  dedicated ports rather than adopting the other application.
- Status at implementation review: `READY_FOR_HUMAN_REVIEW`; canonical proof
  passed with exit code 0. The task was later closed in §13.

## 10. Acceptance pilot — 2026-12-11

Authorized by the human owner on 2026-12-11: a real Contact Discovery V3 run over
all 65 saved Research V2 candidates for `cmxg6qs4p0000sgsw57fqdnw1`, with a
5 EUR maximum budget. No Research re-run, no email sending, no first-contact
execution, no production deployment and no commit/push.

### 10.1 Preflight

- The new `ContactDiscoveryModule` was loaded by the API build and the pilot
  used the compiled V3 service/runner, not the archived implementation.
- There were **0** active first-contact executions and **0** pending Stage 05
  research markers.
- The previously published SDR-016/SDR-017 runs were `contact-discovery-v2` and
  `contact-discovery-v2.1`; the Communication gate accepts only V3, so they are
  readable but not send-eligible.
- The Firecrawl key was configured from the existing valid user environment
  value; the value was never printed. A single `example.com` scrape confirmed
  the key before the pilot.
- No API automation/scheduler was used for the pilot; the one-off pilot harness
  called the V3 service directly for the 65 companies, so no additional research
  or discovery run was started.

### 10.2 Run result

| Field | Value |
| --- | --- |
| Run | `cmxj0aycd0000xosw58aov7gy` |
| Version | `contact-discovery-v3` |
| Status / published | `COMPLETED` / published |
| Processed / accepted / excluded / technical | **65 / 64 / 1 / 0** |
| Classification | EXACT 5, CATEGORY 54, UNKNOWN 6 |
| Companies with contacts / with confirmed contact | **56 / 56** |
| Confirmed / unconfirmed emails | **92 / 0** |
| Communication queue (read-only selection) | **55 primaries / 36 alternatives** |
| Duration | 210 s |
| Firecrawl / Exa / DeepSeek calls | **241 / 37 / 101** |
| Prompt / completion tokens | **871,897 / 15,047** |
| Estimated cost | **$1.4544** (budget $4.60; no budget stop) |
| Commercial exclusion | VINOKO — `IRRELEVANT_BUSINESS` |

Companies with no contacts (9): Nordic Sauna, SOLIDECO, Pirtsdeli.lv,
RINO Grupa, ATEX, DEPO DIY, Kokmateriālu tirdzniecības grupa, VMS Timber and
VINOKO. VINOKO is the only commercial exclusion; the others remain commercially
qualified without a verified contact.

### 10.3 Control candidates

Three obviously unsuitable controls were run through the same V3 runner without
touching the Research result:

| Control | Commercial fit | Decision | Contacts |
| --- | --- | --- | ---: |
| Swedbank Latvija | mismatch | EXCLUDED | 0 |
| Rimi Latvija | mismatch | EXCLUDED | 0 |
| Microsoft Latvija | mismatch | EXCLUDED | 0 |

### 10.4 Contacts UI and Communication check

- The existing Contacts tab rendered the V3 run as `Contacts 64`, paginated at
  20 companies per page, and showed confirmed V3 addresses; the excluded segment
  showed exactly one VINOKO row and no page errors.
- Rendering the research page invoked the existing Communication tab preparation
  endpoint. The V3 queue is now persisted with **55 PREPARED recipients and 36
  alternatives** from the V3 run. The previous 32 PREPARED rows for this research
  were replaced by the existing reconciliation. This research had no
  SENT/SKIPPED rows and no execution, so no delivery history was lost. No email
  was sent and no execution was started.
- First-contact readiness reports the V3 queue and 55 recipients with only the
  `COMMUNICATION_NOT_CONFIGURED` blocker (the initial email is not configured).
- AVE Riga is the one confirmed company without a queue recipient because it
  shares the `timbermarket.eu` domain with Danfort Wood; the deterministic
  selector keeps one recipient per domain.

### 10.5 Findings for human review

1. **Own-company false positive:** Premium Timber Hub / Alfasis is in the prepared
   queue (a sender-domain address and an Alfasis address). V3 has no own-company
   exclusion; do not send until this is resolved.
2. **AVE Riga queue loss:** confirmed address on `averiga.lv` is omitted because of the
   shared domain rule.
3. **Weak-source contacts:** 12 contacts come from directory sources; two of them
   (Danfort Wood, AMEKSS) use Exa library place pages rather than the company
   website. They are LLM-confirmed but need human audit.
4. **No unconfirmed contacts:** all 92 addresses were marked confirmed by the
   model; no technical failures occurred. This is model confidence, not proof of
   correctness.
5. **Queue preparation side effect:** opening the existing research page prepared
   the V3 queue as described above; no communication execution or send occurred.

The full 65-company table, contact audit with source URLs/quotes, comparisons,
controls and usage are in
`apps/api/.runs/contact-discovery-v3-pilot-2026-12-11T13-13-14-800Z/report.md`
and `results.csv` (git-ignored real contact data; not committed).

At pilot submission SDR-018 remained `READY_FOR_HUMAN_REVIEW` pending the
owner's evaluation; it was later accepted in §13.

The V3 run was published in the local development PostgreSQL database. This is
not a production deployment. The SDR-016/SDR-017 result rows, decisions,
metadata and usage are unchanged; only the existing publication mechanism moved
the published flag from V2.1 to V3 and the derived recipient queue was
reconciled. No historical result was rewritten or deleted.

## 11. Pilot corrections — 2026-12-11

The owner accepted the pilot methodology and authorized only the concrete
findings to be fixed inside SDR-018. No new task, no methodology change, no paid
65-candidate rerun and no additional architecture.

### 11.1 Code corrections

1. **Own-company protection** — `contact-discovery.owner.ts` derives the sender
   identity from the assigned account's mailbox domain and optional signature
   company name. `isOwnCompany` excludes a company by domain, company name or
   sender-domain contact. Premium Timber Hub / Alfasis is excluded generically;
   no customer domain is hardcoded.
2. **Communication deduplication** — `selectRecipients` now keys companies by
   their result id, not by the catalogue host. A second company on the same
   catalogue host receives a deterministic unique queue key; duplicate result
   ids and duplicate primary emails remain suppressed. AVE Riga and Danfort Wood
   are separate candidates.
3. **Evidence strength** — an Exa library place page (`exa.ai`) is not a company
   page or a catalogue card. Such contacts are stored but never confirmed for
   sending. Danfort Wood and AMEKSS therefore leave the send-eligible set; other
   directory contacts with their actual source pages remain auditable.
4. **UNKNOWN identity** — an UNKNOWN `mismatch` is now
   `INSUFFICIENT_EVIDENCE` (UNVERIFIED), not a proven `IRRELEVANT_BUSINESS`.
   VINOKO's `vinoko.lv` page describes geodesy, while the Research candidate may
   refer to a namesake timber company; the exclusion is therefore unverified,
   not a commercial judgement. The other UNKNOWN decisions are unchanged and
   require a positive commercial fit; contact presence alone never qualifies a
   company.
5. **Pilot run safety** — the original run has validation contract 3. Corrected
   runs use `contact-discovery-v3.1` with contract 4. The pilot's derived queue was deleted and
   `recipientQueueSourceRunId` was reset; the run remains published only for
   historical Contacts review. It cannot satisfy the Communication gate or
   start a first-contact execution.

### 11.2 Corrected evaluation from stored data

No paid provider call was made. The stored pilot result/pages/contacts were
re-evaluated with the corrected rules:

| Field | Original | Corrected |
| --- | ---: | ---: |
| Accepted / excluded / technical | 64 / 1 / 0 | **63 / 2 / 0** |
| Companies with confirmed contact | 56 | **53** |
| Confirmed / unconfirmed emails | 92 / 0 | **88 / 4** |
| Queue recipients / alternatives | 55 / 36 | **53 / 35** |
| AVE Riga in queue | no | **yes** |
| Danfort Wood / AMEKSS in queue | yes / yes | **no / no** |
| Premium Timber Hub / Alfasis in queue | yes | **no** |
| VINOKO status | NOT_QUALIFIED | **UNVERIFIED** |

The original pilot files are preserved as `report-original.md`,
`results-original.csv` and `summary-original.json`. The corrected files are
`report.md`, `results.csv` and `summary-corrected.json` in the same
`apps/api/.runs/contact-discovery-v3-pilot-2026-12-11T13-13-14-800Z/`
directory. The corrected report has all 65 companies, all 92 contact records,
the 4 unconfirmed records, the two exclusions and the full source audit.

### 11.3 Regression coverage

- `test/contact-discovery-v3/result.test.ts` — own-company exclusion from sender
  identity, UNKNOWN mismatch as insufficient evidence, contract 4 metadata.
- `test/contact-discovery-v3/runner.test.ts` — Exa library source remains
  unconfirmed.
- `test/research-recipient-queue.test.ts` — companies sharing a catalogue domain
  remain separate recipients; duplicate result ids and duplicate primary emails
  are suppressed.
- `test/first-contact/communication-validation.test.ts` — contract 3 (the
  original pilot) is blocked; contract 4 is accepted for confirmed grounded
  contacts.

At corrections submission SDR-018 remained `READY_FOR_HUMAN_REVIEW`; it was
  later accepted in §13.

### 11.4 Canonical verification after corrections

Executed on 2026-12-11 with the command in §7. **Whole command exit code: 0.**

- API build — **PASS** (`prisma generate` 7.10.1 and `tsc`).
- API tests — **PASS**: **54 files / 518 tests**, 0 failed, 0 skipped.
- Web `verify:web` — **PASS**: typecheck, lint, **35 files / 284 tests**, Prettier.
- Playwright `e2e:web` — **PASS**: **81 tests passed, 0 failed, 0 skipped**
  (3.1 minutes).
- Whole command — **exit code 0**.

The corrected evaluation was generated from stored pilot data with no paid
provider call. The original run and its contract-3 results remain only as
historical evidence; its queue is empty, its Communication source marker is
null and first-contact cannot use it.

## 12. V3.1 reprocessing run — 2026-12-11

The owner authorized a new data-processing run in local DEV using the normal
module run lifecycle, validation and publication, provided it could be done
without paid provider calls.

### 12.1 Feasibility result

The original pilot persisted **derived result rows**, page diagnostics (URL,
title, character count), Exa query/result lists, contact quotes and reason text,
but it did **not** persist raw Firecrawl page markdown, raw Exa payloads or raw
DeepSeek responses. A full V3.1 pipeline replay is therefore technically
impossible without paid calls.

A reprocessing run from the stored derived results is possible and was executed.
A temporary one-off runner mapped those rows to the normal V3.1 service; the
service itself performed the usual start, lease, validation, result projection,
publication and queue lifecycle. No additional replay infrastructure was added
to the application and no paid call was made.

### 12.2 New run

| Field | Value |
| --- | --- |
| Run | `cmxj63ill0000osswcr475jmx` |
| Version / contract | `contact-discovery-v3.1` / **4** |
| Processed / accepted / excluded / technical | **65 / 63 / 2 / 0** |
| Companies with contacts / with confirmed contact | 56 / **53** |
| Confirmed / unconfirmed emails | **88 / 4** |
| Queue | **53 primary / 35 alternatives** |
| Duration | 0.76 s (no provider calls) |

The original `contact-discovery-v3` pilot run and all original result rows are
preserved. The new run superseded its publication flag under the existing
lifecycle; no original result row was rewritten.

### 12.3 Practical checks

- Contacts UI: **Contacts 63**, 20 companies on the retained page; excluded
  segment has exactly two rows — Premium Timber Hub / Alfasis (own company) and
  VINOKO (insufficient commercial evidence). No browser errors.
- Communication: **Communication 53**, “Showing 1–25 of 53 companies”; AVE Riga
  present; Premium Timber Hub / Alfasis, Danfort Wood and AMEKSS absent.
- First-contact readiness: 53 PREPARED recipients, no active execution, no
  sends, and only `COMMUNICATION_NOT_CONFIGURED` as a blocker.
- Dynamic own-company check: after the run, changing the assigned account
  signature to `Mato Sauna` added `QUEUE_RECIPIENT_OWN_COMPANY` to readiness;
  restoring `Premium Timber Hub` removed it. The account was restored
  immediately. This proves the protection reads the current sender identity,
  not only the identity present when Contact Discovery ran.

### 12.4 Commercial evidence for the requested UNKNOWN companies

Full page URLs, titles, model reasons and contact quotes are in the V3.1 report.

- **Mato Sauna** — `fit`, accepted with a contact on `matosauna.lt`. Stored pages include
  the company site, contact page, `pirties-dailylentes` product page and delivery
  information; the model reason states thermally modified Abachi cladding and
  delivery outside Lithuania. Contact quote is the address on the contact page.
- **Stora Enso Latvija** — `fit`, accepted with two contacts. Stored pages include
  the Launkalne sawmill page and the Thermowood cladding/decking product page;
  contacts are the board member and Launkalne procurement contact with stored
  quotes from the Stora Enso Forest selling page.
- **VMS Timber** — `fit`, accepted without a contact. Stored pages show the VMS
  Timber site and a timber category page. The “Thermory subsidiary” wording is
  the model reason, not an independently quoted page fact in the saved
  diagnostics. It does not enter the queue because no contact was found.

The six UNKNOWN decisions are unchanged from §11: own-company exclusion,
Mato/Stora/Sēlijas accepted with contacts, VMS accepted without a contact, and
VINOKO unverified.

### 12.5 Canonical verification

**PASS, exit code 0**: API build; API **54 files / 520 tests**; `verify:web`
**35 files / 284 tests**; Playwright **81/81** in 3.6 minutes.

The V3.1 report, results and contact audit are in
`apps/api/.runs/contact-discovery-v3.1-acceptance-2026-12-11/`.

At corrections submission SDR-018 remained `READY_FOR_HUMAN_REVIEW`; it was
  later accepted in §13.

## 13. Closure — DONE / HUMAN_APPROVED (2026-12-11)

The human owner accepted the SDR-018 technical implementation, the pilot
corrections, the V3.1 publication mechanism, the Communication integration and
the canonical verification. Research V2 and Contact Discovery V3.1 are the
approved realizations. They will be revisited only for concrete defects found in
practical use.

### 13.1 Known limitations preserved after closure

1. **V3.1 was reprocessed from derived V3 result rows, not from full provider
   responses.** Raw Firecrawl markdown, raw Exa payloads and raw DeepSeek
   responses were not persisted by the original pilot. A full V3.1 pipeline
   replay will require separately authorized paid provider calls.
2. **Mato Sauna's commercial activity in Latvia remains uncertain.** The stored
   pages support a sauna-materials retailer, but the Latvia-market commercial
   activity still needs verification before any real sending is authorized.
3. **Stora Enso contact suitability for the specific product remains uncertain.**
   The stored evidence supports the Launkalne sawmill and Thermowood pages, but
   the fit of the two named contacts to this specific Thermory/Abachi product
   requires verification before sending.
4. **Contact Discovery acceptance is not permission to start email sending.**
   The Communication gate, explicit first-contact start, initial-email
   configuration, policy, suppression and execution safeguards remain in force.
   The V3.1 run has 53 prepared recipients and only
   `COMMUNICATION_NOT_CONFIGURED` as a readiness blocker; no execution or send
   was started.
5. **VINOKO remains UNVERIFIED (`INSUFFICIENT_EVIDENCE`), not a proven commercial
   rejection,** because of the namesake/identity risk. It is not queue-eligible.
6. **Directory contacts require human review before communication.** Four
   contacts are unconfirmed in V3.1 (two own-company and two Exa-library-source).
   The remaining directory contacts keep their actual source pages and quotes;
   no mandatory two-source or mandatory-manual-review rule was introduced.
7. **V3.1 publication is local DEV only.** No production publication, no live
   Ubuntu DB migration and no email sending occurred.

No additional paid call, email send, first-contact execution, Research change or
production publication was made for this closure.
