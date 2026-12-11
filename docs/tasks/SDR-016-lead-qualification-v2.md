# SDR-016 — Lead Qualification V2 (Research V2 integration)

## 1. Task ID and status

`SDR-016` — `DONE / HUMAN_APPROVED` (2026-12-10). Registered on 2026-12-10 after the human
owner authorized registration, implementation, the narrow Research Freeze exception and the
verification run. The owner accepted the technical verification and the experimental Latvia
pilot and authorized closure on 2026-12-10; see §10 for the immutable pilot baseline.

The contract was reviewed by Današas and approved by Marijus in three iterations (v1, v2, v3).
The v3 corrections are incorporated: identity semantics, one canonical start key for manual and
automatic V2 launches, and pilot sending safety.

## 2. Objective

Integrate Lead Qualification with the persisted Research V2 result so that:

1. a V2 research is qualified automatically after a successful completion;
2. `EXACT_PRODUCT` and `PRODUCT_CATEGORY` candidates are accepted without systematic semantic
   re-evaluation;
3. `UNKNOWN` candidates receive a bounded verification (Research data → page content → one LLM
   call) and are excluded when the verification cannot establish target-market relevance;
4. existing Contact Discovery V1 collects company information and contacts;
5. every company receives `ACCEPTED` or `EXCLUDED` with a concrete reason; there is no human
   review queue;
6. Research, the database schema, the read API, the Contacts UI and the Communication
   contracts remain compatible.

## 3. Authorized scope and paths

API:

- `apps/api/src/modules/lead-qualification/lead-qualification.input.ts`
- `apps/api/src/modules/lead-qualification/lead-qualification.types.ts`
- `apps/api/src/modules/lead-qualification/lead-qualification.constants.ts`
- `apps/api/src/modules/lead-qualification/lead-qualification.decision.ts`
- `apps/api/src/modules/lead-qualification/lead-qualification.service.ts`
- `apps/api/src/modules/lead-qualification/lead-qualification.repository.ts`
- `apps/api/src/modules/lead-qualification/lead-qualification.module.ts`
- `apps/api/src/modules/lead-qualification/contact-discovery/contact-discovery.qualifier.ts`
- `apps/api/src/modules/lead-qualification/contact-discovery/contact-discovery.unknown.ts` (new)
- `apps/api/src/modules/lead-qualification/contact-discovery/contact-discovery.website.ts` (new)
- `apps/api/src/modules/lead-qualification/contact-discovery/contact-discovery-pipeline.ts`
- `apps/api/src/modules/lead-qualification/contact-discovery/contact-discovery.runtime.ts`
- `apps/api/src/modules/lead-qualification/contact-discovery/contact-discovery.automation.ts`
- `apps/api/src/modules/lead-qualification/contact-discovery/contact-discovery.module.ts`
- `apps/api/src/modules/research/research.service.ts` (narrow freeze exception, §4.1)
- `apps/api/src/modules/research/research.module.ts` (narrow freeze exception, §4.1)
- API tests under `apps/api/test/**`

Web:

- `apps/web/features/track-research/model/stage05-browser.ts`
- `apps/web/features/track-research/model/stage05-browser.test.ts`

Documentation:

- `docs/tasks/README.md`
- `docs/tasks/SDR-016-lead-qualification-v2.md` (this document)

No other path is authorized.

Mechanical consequence of the authorized `RunUsage` change: the default usage literal in
`lead-qualification.engine.ts` gains `unknownEvaluations` and `unknownSkipped` so the shared
budget type stays complete. No behaviour changes there.

## 4. Explicit exclusions

- No Research prompt, request parameter, model, stage or result-format change.
- No change to `rawResponse`, the Research parser or the Research UI contract.
- No Prisma schema or migration change.
- No deletion or rewriting of existing research, lead-qualification or communication rows.
- No re-qualification mechanism and no second run for one research.
- No new endpoint; the existing `POST /research/:jobId/lead-qualification` routes by the
  Research result version.
- No systematic LLM evaluation of `EXACT_PRODUCT` / `PRODUCT_CATEGORY`.
- No hardcoded company names, domains or partner exclusions.
- No new module, framework, dependency, queue or scheduler infrastructure beyond the narrow
  pending-marker sweep that reuses the existing automation service.
- No real Latvia pilot execution; it remains a separately authorized operation.

### 4.1 Research Freeze exception (narrow)

The freeze exception covers exactly two changes:

1. `research.service.ts` — the final COMPLETED write additionally sets
   `stage = '05-contact-discovery-pending'`, and after the write the automation service is
   asked to start the qualification run. The prompt, request, parser, result and
   `rawResponse` are untouched.
2. `research.module.ts` — imports `ContactDiscoveryModule` so the automation service can be
   injected.

No other file under `apps/api/src/modules/research` is changed.

## 5. Design summary

### 5.1 Reused unchanged

Run/result lifecycle, leases, resume, publication, cursor pagination, Prisma models, Contact
Discovery V1 pipeline, SSRF/TLS-safe HTTP client, `metadata.contactDiscovery` shape, read API,
Contacts UI, recipient queue, first-contact, `llmChat`, Exa, `verifyPageIdentity`, and the
legacy qualification engine (kept for V1 routing).

### 5.2 New or changed behaviour

- **Input adapter:** `schemaVersion: 2` results are mapped to `SourceCompany` with normalized
  domain, full `websiteUrl` (market path preserved), evidence URLs and `proposedRelevance`.
  `schemaVersion: 1` behaviour is unchanged.
- **Website normalization:** annotations such as `(listed)` are removed; a full URL with a
  market path (`/lv`, `/lt`) is preserved; candidates without a domain are resolved through
  Exa plus `verifyPageIdentity` before any content evaluation.
- **Routing:** a V2 study uses the V2 qualifier; a V1/unversioned study uses the legacy engine.
- **UNKNOWN verification:** Research data first (no URL → `INSUFFICIENT_EVIDENCE` without LLM),
  up to 3 evidence pages, one `deepseek-flash` call with the product name, description,
  Commercial category, target country, candidate data and page text. One retry is allowed for
  a technical failure. The verdict maps to `ACCEPTED` (relevant + target), `IRRELEVANT_BUSINESS`,
  `COUNTRY_MISMATCH`, `INSUFFICIENT_EVIDENCE` or `PROCESSING_FAILED`.
- **Own company:** the domain of the research's assigned sender account, when known and not a
  free-mail domain, is excluded with `OWN_COMPANY`. Communication configuration is not a
  precondition; without it no self-exclusion occurs.
- **Identity:** unconfirmed homepage identity is not a rejection ground and has no decision role.
  Contact attribution (`isUsableSource`, `hasCompanyAssociation`) prevents unrelated-domain
  emails from becoming `usable`. A positive identity-mismatch detector is not implemented; this
  limitation is documented.
- **Final decision:** usable email → `ACCEPTED`; otherwise the reason reflects the cause:
  no domain / unreachable homepage → `WEBSITE_UNAVAILABLE`, reachable site without a usable email
  → `EMAIL_NOT_FOUND`, UNKNOWN-specific reasons as above, duplicates → `DUPLICATE_COMPANY`,
  technical exceptions → `PROCESSING_FAILED`.
- **Foreign telephone:** `FOREIGN_TELEPHONE_NO_TARGET_ESTABLISHMENT` is not used for V2 decisions.
- **Idempotency:** every V2 launch uses the canonical key
  `stage05:contact-discovery-v2:<researchId>`. Manual and automatic launches share it; a
  conflicting explicit key is rejected with `409`; a completed run is returned instead of a new
  one. Re-qualification is out of scope.
- **Automation:** the pending marker is set atomically with the COMPLETED write; it is cleared
  only after the run row exists. A 60-second sweep recovers pending markers without a restart;
  the startup recovery also covers V1 and V2 AUTO runs.
- **Accounting:** `RunUsage` records `unknownEvaluations`, `unknownSkipped`, actual `llmCalls`
  and `retries`; each result records `metadata.unknownVerification`.

### 5.3 Contact Discovery limitations (accepted)

- No product/category or target-market re-evaluation for `EXACT_PRODUCT` / `PRODUCT_CATEGORY`.
- No positive identity-mismatch detection; unconfirmed identity is diagnostic only.
- No geographal re-evaluation beyond address/phone evidence; foreign address/phone is not a
  rejection ground.
- No page text is persisted by the pipeline; the UNKNOWN verifier fetches its own pages.
- `maxFetches` / `maxSearches` limits are declared but not enforced; the real bounds are one
  homepage, five contact pages and two Exa queries with three fetched pages.

## 6. Acceptance criteria

Universal (not tied to the pilot data):

1. A `schemaVersion: 2` result with N candidates is accepted; `schemaVersion: 1` behaviour is
   unchanged.
2. `EXACT_PRODUCT` / `PRODUCT_CATEGORY` cause no LLM call; `usage.llmCalls` equals the actual
   UNKNOWN verifier calls; `unknownEvaluations + unknownSkipped` accounts for every UNKNOWN.
3. Every UNKNOWN has a recorded decision, reason and evidence (when the LLM was called).
4. No `NEEDS_REVIEW`; every company has `ACCEPTED` or `EXCLUDED` with a reason.
5. `companyCount = processedCount = acceptedCount + excludedCount`; every company has a result
   row with `metadata.contactDiscovery`.
6. Exactly one published run; the previous publication is superseded and its rows are unchanged.
7. Automatic launch: one AUTO run with the canonical key; repeated calls and API restarts do not
   duplicate it; the sweep recovers without a restart.
8. Manual launch: the same canonical key; the same run is returned; an active run yields `409`;
   a conflicting explicit key yields `409`; a completed run is not replaced.
9. Auto→manual, manual→auto and concurrent launches produce exactly one run with the same ID.
10. Routing: V2 research → V2 qualifier; V1 research → legacy behaviour.
11. Own-company exclusion works only through the assigned sender domain; no hardcoded names or
    domains exist in the code.
12. Candidates without a domain are never grouped as duplicates.
13. No Prisma migration; the migration count is unchanged.
14. No Research change outside §4.1; `rawResponse` and `result.schemaVersion` are unchanged.
15. Unconfirmed identity never causes an exclusion by itself; an unrelated-domain email is not
    `usable` and yields `EMAIL_NOT_FOUND`.
16. Publishing a qualification result cannot create a first-contact execution or send a message;
    the pilot preflight requires zero executions for the research and zero active executions.
17. The canonical proof command passes.

## 7. Proof command

```text
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && npm run verify:web && npm run e2e:web
```

If Playwright is blocked by the sandbox (`spawn EPERM`), the task is `BLOCKED` and the proof is
not weakened.

## 8. Verification result

Executed on 2026-12-10 with the canonical command in §7, exit code **0**.

The first attempt ran in the workspace-write sandbox: the API build, all API tests and
`verify:web` passed, then `e2e:web` failed before any test with the documented
`Error: spawn EPERM`. That is an environment block, not a test failure; the proof was then
executed unchanged in the full-access environment available in this session.

Final run:

- API build — PASS (`prisma generate` 7.10.1 and `tsc`).
- API tests — PASS: **65 files passed, 1 skipped; 638 tests passed, 7 skipped**.
- Web `verify:web` — PASS: typecheck, lint, **35 files / 284 tests**, and Prettier format check.
- Playwright `e2e:web` — PASS: **80 passed, 0 failed, 0 skipped**, 3.2 minutes.
- Whole command — **exit code 0**.

New focused coverage:

- V2 input mapping (market path, annotations, unknown classification, malformed candidates,
  owner domain, legacy behaviour) in `apps/api/test/lead-qualification/input.test.ts`.
- Canonical start key, conflicting key `409`, completed-run reuse, manual→auto reuse, the
  unique-key race fallback, V1/V2 routing and the domain-less duplicate guard in
  `apps/api/test/lead-qualification/v2-run.test.ts`.
- V2 decisions: `OWN_COMPANY`, accepted category, foreign telephone not an exclusion,
  `EMAIL_NOT_FOUND`, `WEBSITE_UNAVAILABLE`, no-page UNKNOWN, irrelevant UNKNOWN, positive
  UNKNOWN and website resolution in `apps/api/test/contact-discovery/v2-qualifier.test.ts`.
- UNKNOWN verifier prompt, verbatim evidence, technical retry and final technical verdict in
  `apps/api/test/contact-discovery/v2-unknown.test.ts`.
- Website normalisation and Exa identity resolution in
  `apps/api/test/contact-discovery/v2-website.test.ts`.
- Research completion marker and automation hook in `apps/api/test/research.start.test.ts`;
  canonical v2 keys, the no-restart sweep and the legacy-marker guard in
  `apps/api/test/contact-discovery.automation.test.ts`.
- User-facing reason labels in `apps/web/features/track-research/model/stage05-browser.test.ts`.

What the proof establishes: the implementation compiles, the complete existing API and web
suites remain green, the new V2 behaviour is covered by focused tests, and the rendered suite
passes with the label change. It does **not** establish a live qualification run; the Latvia
pilot remains separately authorized.

## 9. Remaining blockers or limitations

- The real Latvia pilot was executed as a separately authorized operation on 2026-12-10 and
  accepted by the owner as experimental evidence; it is not a validation of the discovered
  contacts for communication (§10).
- The positive identity-mismatch detector is not implemented; unconfirmed identity has no
  decision role and unrelated-domain emails are filtered by contact attribution (§5.3).
- `EXACT_PRODUCT` / `PRODUCT_CATEGORY` commercial and geographic fit is not re-evaluated; this
  is the accepted limitation of the methodology.
- `e2e:web` still requires an environment where Playwright can spawn its servers; the
  documented `spawn EPERM` block occurs under workspace-write.
- The UNKNOWN verifier is the only paid LLM call in the new pipeline; its real-page quality is
  to be assessed from the pilot results.

## 10. Pilot baseline and closure (2026-12-10)

The owner accepted SDR-016 as `DONE / HUMAN_APPROVED`. The acceptance covers the technical
integration, the verification and the experimental pilot; **it does not confirm that the pilot
contacts are suitable for communication**. The pilot is preserved as the immutable comparison
baseline for SDR-017.

### 10.1 Baseline data

| Field | Value |
| --- | --- |
| Research | `cmxg6qs4p0000sgsw57fqdnw1` (Thermo Abachi Cladding / Latvia, `schemaVersion: 2`) |
| Qualification run | `cmxhdva510000goswyzhi3211` |
| Version | `contact-discovery-v2` |
| Started / completed | 2026-12-10T09:57:26.698Z / 2026-12-10T09:58:12.797Z |
| Duration | 46,099 ms |
| Candidates / accepted / excluded / technical | 65 / 59 / 6 / 0 |
| Distribution | EXACT_PRODUCT 5 (4 accepted, 1 excluded); PRODUCT_CATEGORY 54 (52, 2); UNKNOWN 6 (3, 3) |
| Exclusion reasons | `EMAIL_NOT_FOUND` 3; `INSUFFICIENT_EVIDENCE` 3 |
| Usage | `llmCalls` 5; prompt 20,775; completion 1,266; retries 0; `fetches` 217; `searches` 20; `unknownEvaluations` 5; `unknownSkipped` 1 |
| Queue at closure | 59 `PREPARED`, source run above; no first-contact execution |
| Account at closure | assigned, enabled, SMTP/IMAP `VERIFIED`; initial email subject/body not set |
| Scheduler flag at closure | `FIRST_CONTACT_SCHEDULER_ENABLED=true` |

### 10.2 Known defect classes (not contact values)

The pilot exposed these classes; SDR-017 must prevent them from reaching a send-eligible queue:

- directory-operator addresses accepted for the subject company (AMEKSS, AVE Riga);
- other-company contacts accepted from dealer/branch pages (Priežavoti, Būvniecības nams Kurši);
- unsuitable mailboxes accepted as usable (Harvia `abuse@`);
- partner/other-company addresses accepted (MARS, EK Wood, TanInvest, ALA Kokmateriāli);
- unverified website resolution (AMEKSS, ATEX, AVE Riga);
- malformed or inferred addresses accepted (percent-encoded local parts, a one-letter typo);
- no verified contact for commercially valid companies (Nordic Sauna, JKV Birojs, Pirtsdeli.lv);
- a 403-blocked evidence source skipped without a commercial verdict (Stora Enso Latvija).

Raw personal contact values remain in the database and are not copied into the repository.

### 10.3 Immutability and handover

- The run's `lead_qualification_results` rows, `decision`, `primaryExclusionReason`,
  `metadata`, `usage` and timestamps are **read-only**; no later task may rewrite them.
- The existing publication mechanism may set `publishedAt`/`supersededAt` on this run when a
  later run is published; that is explicitly allowed and does not change the baseline data.
- SDR-017 compares its results against this run and the recorded metrics, never by re-running
  SDR-016.
- SDR-016 is closed; it is not an authorization for contact discovery changes, communication
  or a new pilot. The current queue remains unvalidated for communication.
