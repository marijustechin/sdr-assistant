# SDR-017 — Contact Discovery V2

## 1. Task ID and status

`SDR-017` — `SUPERSEDED` (2026-12-11). Authorized by the human owner on
2026-12-10 after the SDR-016 contract, implementation, verification and
experimental Latvia pilot were accepted. Research V2 remains frozen. The real
Latvia re-pilot is **not** authorized by this task. Verification passed with
exit code 0 (§9). On 2026-12-11 the human owner replaced this realization with
Contact Discovery V3 (SDR-018); see §13. SDR-017 is preserved as a historical,
**not accepted**, contact-discovery solution.

## 2. Objective

Raise Contact Discovery from "a contact was extracted" to "a contact is verifiably attributable
to this company and suitable for a commercial email", and separate commercial qualification
from communication readiness. The task must:

1. keep `EXACT_PRODUCT` / `PRODUCT_CATEGORY` commercially qualified regardless of website,
   e-mail, HTTP availability or a Contact Discovery technical error;
2. represent insufficient evidence, technical failure and proven commercial unsuitability as
   distinct derived states;
3. determine the company's official website identity from independent evidence, not from the
   Research URL alone and not from a contact-domain match;
4. attribute every contact to the company, a partner, the page operator or another company
   using verifiable evidence;
5. use deterministic extraction and validation plus LLM adjudication only where needed;
6. select a commercial contact that passes the same HIGH standard as every automatically sent
   alternative;
7. protect the first-contact queue from legacy, unvalidated or stale sources;
8. keep V1/V2 historical results readable while making their unvalidated contacts ineligible
   for communication;
9. preserve the SDR-016 pilot run as the immutable comparison baseline.

## 3. Authorized scope and paths

API:

- `apps/api/src/modules/lead-qualification/lead-qualification.types.ts`
- `apps/api/src/modules/lead-qualification/lead-qualification.constants.ts`
- `apps/api/src/modules/lead-qualification/lead-qualification.input.ts` (only if version or
  website evidence requires it)
- `apps/api/src/modules/lead-qualification/lead-qualification.decision.ts` (duplicate/status
  helpers only)
- `apps/api/src/modules/lead-qualification/lead-qualification.service.ts`
- `apps/api/src/modules/lead-qualification/lead-qualification.repository.ts`
- `apps/api/src/modules/lead-qualification/lead-qualification.status.ts` (derived three-axis
  status helper)
- `apps/api/src/modules/lead-qualification/lead-qualification.module.ts`
- `apps/api/src/modules/lead-qualification/contact-discovery/*` (existing files and up to three
  new files: `contact-attribution.ts`, `contact-page.ts`, `contact-adjudicator.ts`)
- `apps/api/src/modules/first-contact/first-contact.service.ts`
- `apps/api/src/modules/first-contact/first-contact.store.ts`
- `apps/api/src/modules/first-contact/first-contact.types.ts`
- `apps/api/src/modules/first-contact/prisma-first-contact.store.ts`
- `apps/api/src/modules/first-contact/first-contact.recipient-selection.ts` (validation only)
- `apps/api/src/modules/first-contact/communication-validation.ts` (queue/source/recipient
  gate; the validated version and contract version are a wire contract kept in sync with the
  Lead Qualification producer)
- `apps/api/src/modules/research-communication/research-communication.service.ts`
- API tests under `apps/api/test/**`

Web:

- `apps/web/entities/research/model/stage05.ts` (derived status fields)
- `apps/web/features/track-research/model/stage05-browser.ts` and its test
- `apps/web/features/track-research/ui/research-contacts.tsx` only if a status label is required
  for comprehension

Documentation:

- `docs/tasks/README.md`
- `docs/tasks/SDR-017-contact-discovery-v2.md` (this document)

No other path is authorized.

## 4. Explicit exclusions

- No Research V2 change: prompt, request parameters, parser, result format, model and
  `rawResponse` stay frozen.
- No Prisma schema or migration change; no new database column.
- No rewriting of historical `lead_qualification_results`, decisions, metadata or usage.
- No second qualification of the same research for the same version.
- No new top-level module, queue, worker, crawler or dependency.
- No mandatory human review queue.
- No hardcoded Latvia companies, domains, products or country rules; no company-specific
  business rules.
- No e-mail sending, first-contact execution, queue start or communication operation.
- No real Latvia re-pilot; it remains a separately authorized operation after this
  implementation is reviewed.
- No commit or push.

## 5. Design

### 5.1 Three derived axes (no migration)

| Axis | Values | Source |
| --- | --- | --- |
| `commercialStatus` | `QUALIFIED` / `NOT_QUALIFIED` / `UNVERIFIED` | `decision` + `primaryExclusionReason` |
| `contactStatus` | `VERIFIED_CONTACT` / `NO_VERIFIED_CONTACT` / `NOT_EVALUATED` | validated contacts in `metadata.contactDiscovery` |
| `operationalStatus` | `COMPLETED` / `TECHNICAL_FAILURE` / `SKIPPED` | `technicalFailure`, `PROCESSING_FAILED` |

Mapping:

- `ACCEPTED` with a usable HIGH contact → `QUALIFIED` + `VERIFIED_CONTACT`;
- `ACCEPTED` without a usable contact (former `EMAIL_NOT_FOUND` / `WEBSITE_UNAVAILABLE`) →
  `QUALIFIED` + `NO_VERIFIED_CONTACT`;
- `IRRELEVANT_BUSINESS`, `COUNTRY_MISMATCH` → `NOT_QUALIFIED`;
- `OWN_COMPANY`, `DUPLICATE_COMPANY` → `NOT_QUALIFIED` (administrative);
- `INSUFFICIENT_EVIDENCE` → `UNVERIFIED`;
- `PROCESSING_FAILED` → `UNVERIFIED` + `TECHNICAL_FAILURE`.

`decision` and `primaryExclusionReason` remain in the database for compatibility; the API
derives the three axes. `EMAIL_NOT_FOUND` and `WEBSITE_UNAVAILABLE` become communication
blockers, not commercial exclusions.

### 5.2 Official website identity

`siteIdentity`: `official` / `third-party-profile` / `unresolved` / `mismatch`.

- The Research URL is a starting signal, never automatic confirmation.
- `official` requires independent company-identity evidence: the page identifies the company
  (name plus legal/address/registration/contact evidence) and the page is not a catalogue,
  marketplace, partner or another company.
- A matching registrable domain is a strong signal but not sufficient for corporate-group
  domains, branches and subsidiary pages.
- A catalogue page about the company is `third-party-profile`; it may be a valid contact source,
  but its operator is not the company.
- A domain that serves another company is `mismatch`; its operator's contacts are never
  attributed to the candidate.

### 5.3 Contact attribution

Every contact carries:

- `pageOwner`: `company` / `third-party-catalog` / `partner-dealer` / `unknown`;
- `subject`: `company` / `other-company` / `page-operator` / `unknown`;
- `attribution`: `company` / `partner` / `page-operator` / `other-company` / `unknown`;
- `confidence`: `high` / `medium` / `low`;
- `suitable` and `suitabilityReason`;
- evidence: source URL, verbatim quote, JSON-LD path where available.

Deterministic rules (evidence-based, not source-type based):

1. e-mail domain equals the company's registrable domain → `company`, HIGH when the page
   subject or the page's own identity supports the company;
2. e-mail domain equals a third-party page host, and that page is not the official site →
   `page-operator`;
3. e-mail domain belongs to another company or partner present in the block → `other-company`
   or `partner`;
4. free-mail address published in a company-specific block/card and attributed by context →
   `company`, HIGH only when the contextual evidence is specific; otherwise MEDIUM;
5. JSON-LD organisation/contact data for the company in the same block → strong evidence;
6. a dealer/branch list attributes addresses to the listed companies, not to the site owner;
7. a catalogue card that names the company and publishes the company's own contact → `company`;
8. a catalogue operator's own address → `page-operator`.

MEDIUM contacts are stored but can never become a send-eligible primary or alternative.
LOW/unknown contacts are stored as evidence but not used for sending.

### 5.4 LLM adjudication

- Used only for ambiguous blocks (unknown/low/medium conflicts), one call per company, not per
  contact.
- Input: company identity plus bounded contact blocks with their URL, quote, context and
  deterministic signals.
- Output: for every supplied contact ID, attribution, purpose/role, confidence, evidence quote
  and URL, rationale.
- Validation: contact IDs must exist; no new address can be returned; quotes must be present in
  the supplied context; HIGH is accepted only when the deterministic evidence class supports it.
- The LLM may confirm, downgrade or resolve ambiguity; it cannot invent a contact or promote a
  page-operator/other-company contact to the company.
- Context and call limits are initial configurable parameters, not fixed methodology limits.
- Initial model: `deepseek-flash`.

### 5.5 Contact suitability and selection

- Rejected for commercial sending: `abuse@`, `postmaster@`, `hostmaster@`, `webmaster@`,
  `security@`, `privacy@`, `noreply`, `no-reply`, `donotreply`, `bounce@`, `mailer-daemon@`
  and equivalent automated mailboxes.
- Primary and every automatically sent alternative require `attribution=company`,
  `confidence=high`, `suitable=true`.
- Ranking: sales/wholesale → general → individual; company domain before free-mail; company
  brand local part before a personal address on a group domain; deterministic tie-breaks.
- No inferred or guessed address correction; malformed values are removed, not repaired.

### 5.6 Queue and first-contact protection

- Queue preparation accepts only the latest published run whose `qualificationVersion` is in the
  validated set (`contact-discovery-v2.1`), and only when every `ACCEPTED` result carries
  `metadata.contactDiscovery.validation.contractVersion >= 2`.
- Every selected recipient must correspond to a validated result with a HIGH company contact;
  alternatives are subject to the same rule.
- First-contact readiness and `assertLaunchable` check, in addition to the existing conditions:
  - `queueSourceRunId === latestPublishedRunId`;
  - the source run's version is validated;
  - the prepared recipients match the validated results (per-recipient check by
    `sourceResultId` and the result's usable contact set).
- The same check applies to `resume` and to scheduler processing of an existing execution.
- A stale, legacy, mixed or unvalidated queue is blocked with a concrete reason
  (`QUEUE_STALE`, `QUEUE_SOURCE_UNVALIDATED`, `QUEUE_RECIPIENT_UNVALIDATED`).
- No new per-recipient column: the existing `sourceResultId`, `primaryEmail`,
  `alternativeEmails` and the source run's result JSON are sufficient.

### 5.7 Versioning and compatibility

- New qualification version `contact-discovery-v2.1`, canonical key
  `stage05:contact-discovery-v2.1:<researchId>`.
- SDR-016 runs (`contact-discovery-v2`) remain readable in Contacts, but are not queue-eligible.
- The new run is a separate row; the SDR-016 run is never updated.
- Historical V1/V2 results stay readable; their unvalidated contacts cannot pass the queue gate.
- The existing publication mechanism may supersede the SDR-016 `publishedAt` when the SDR-017
  run publishes; this is allowed by the closure record and does not change baseline data.

### 5.8 Metrics

Run `usage` (JSON, no migration) adds counters for: website queries/fetches, contacts extracted,
company HIGH/MEDIUM/LOW, partner, page-operator, other-company, unsuitable rejections, LLM
adjudication calls/tokens/retries. Per result `metadata.contactDiscovery.validation` records the
contract version, site identity and attribution counts. Cost remains token/call telemetry; no
price table is invented.

## 6. Implementation sequence

1. Queue/first-contact guard for legacy and unvalidated queues (before any communication).
2. Three-axis status derivation and commercial/contact separation.
3. Page profile, official-site identity and deterministic attribution.
4. LLM adjudication for ambiguous blocks.
5. Contact suitability and best-contact selection.
6. Metrics, compatibility and tests.
7. Canonical proof; the Latvia re-pilot remains separately authorized.

## 7. Acceptance criteria

### Universal

1. `EXACT_PRODUCT` / `PRODUCT_CATEGORY` with no website, no e-mail or an HTTP failure remain
   `QUALIFIED`; `contactStatus` is `NO_VERIFIED_CONTACT`, not `EXCLUDED`.
2. A Contact Discovery technical error does not change established commercial fit; it is
   `UNVERIFIED`/`TECHNICAL_FAILURE` only where commercial fit was not established.
3. UNKNOWN distinguishes `INSUFFICIENT_EVIDENCE` (`UNVERIFIED`), technical failure (`UNVERIFIED`
   + `TECHNICAL_FAILURE`) and proven unsuitability (`NOT_QUALIFIED`).
4. Research URL alone never confirms an official site; a catalogue/partner domain is classified
   as third-party or mismatch.
5. A page-operator address is never attributed to the subject company; dealer/branch pages do
   not contribute other companies' addresses.
6. A free-mail address can reach HIGH only with specific, verifiable ownership evidence.
7. No automatically sendable primary or alternative is MEDIUM, LOW, page-operator,
   other-company, unsuitable or unvalidated.
8. The LLM cannot return an address not present in the supplied evidence; HIGH is not based on
   an LLM declaration alone.
9. Legacy, stale, mixed or unvalidated queues are blocked at preparation, start, resume and
   scheduler processing.
10. Historical results remain readable; their contacts cannot bypass the new gate.
11. No migration; no Research change; no new module or dependency.
12. Metrics are recorded in `usage`/metadata.

### Latvia regression (audited, no hardcoded business rules)

- No known wrong or unsuitable address from the SDR-016 pilot reaches a send-eligible recipient
  list (directory-operator, other-company, partner, abuse/automated, malformed/inferred).
- Nordic Sauna, JKV Birojs / Koku Bode and Pirtsdeli.lv remain commercially `QUALIFIED` with
  `NO_VERIFIED_CONTACT`.
- Sēlijas mežs (catalogue card with the company's own domain contact) may remain `QUALIFIED`;
  VMS Timber and VINOKO require company-activity evidence, not keyword-only catalogue data.
- SDR-016 results, usage, decisions and metadata remain unchanged.

### Synthetic universality

Tests must cover other markets and products with no company-specific rules: official site,
catalogue card, dealer list, group domain, free-mail with strong evidence, directory operator,
abuse mailbox, no website, technical failure, legacy queue, stale queue, medium-only contacts.

## 8. Proof command

```text
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && npm run verify:web && npm run e2e:web
```

If `apps/web` is not changed, the API-only command is sufficient; if it is changed, all four
gates are mandatory. `e2e:web` requires an environment where Playwright can spawn its servers;
a sandbox block is reported as `BLOCKED`, not weakened.

## 9. Verification result

Executed on 2026-12-10 with the canonical command in §8, exit code **0**.

- API build — PASS (`prisma generate` 7.10.1 and `tsc`).
- API tests — PASS: **69 files passed, 1 skipped; 673 tests passed, 7 skipped**.
- Web `verify:web` — PASS: typecheck, lint, **35 files / 284 tests**, Prettier format check.
- Playwright `e2e:web` — PASS: **80 passed, 0 failed, 0 skipped** (3.3 minutes).
- Whole command — **exit code 0**.

New focused coverage:

- Evidence-based attribution in
  `apps/api/test/contact-discovery/contact-attribution.test.ts`: company domain, catalogue
  operator, other-company dealer page, free-mail catalogue card (MEDIUM), abuse mailbox,
  percent-encoded artefact, truncated-role mailbox, group-domain brand local part.
- LLM adjudication validation in
  `apps/api/test/contact-discovery/contact-adjudicator.test.ts`: quote-bound HIGH promotion,
  HIGH downgrade without a quote, invented quote rejected, unknown contact id rejected, no
  address can be returned.
- Queue gate in `apps/api/test/first-contact/communication-validation.test.ts`: stale,
  legacy, missing contract, MEDIUM primary, page-operator/abuse alternative, valid queue.
- Three-axis derivation in `apps/api/test/lead-qualification/status.test.ts`.
- Qualifier separation and catalogue-operator regression in
  `apps/api/test/contact-discovery/v2-qualifier.test.ts` (no e-mail, no website, technical
  failure, operator address, UNKNOWN outcomes).
- Official/third-party/mismatch identity in
  `apps/api/test/contact-discovery/v2-website.test.ts`.
- v2/v2.1 isolation and canonical key in
  `apps/api/test/lead-qualification/v2-run.test.ts`.
- Unvalidated publication does not replace the queue in
  `apps/api/test/research-recipient-queue.test.ts`.
- Stale-queue start and resume blocking in
  `apps/api/test/first-contact.lifecycle.test.ts`.

What the proof establishes: the implementation compiles, the complete existing API and web
suites remain green, the new attribution, adjudication, separation and queue-gate behaviour
is covered by focused tests, and the rendered suite passes. It does **not** establish the
real Latvia re-pilot or a live 100 % attribution audit; that remains separately authorized.

## 10. Remaining blockers or limitations

- The real Latvia re-pilot (same 65 candidates) is not authorized by this task; it follows
  review of this implementation. The 100 % attribution target is an audited pilot target,
  not a universal guarantee.
- The current 59-recipient SDR-016 queue remains unvalidated for communication and is blocked
  by the new source-version, source-freshness and per-recipient checks.
- The validated version and attribution contract version are a wire contract repeated on the
  consumer side (`first-contact/communication-validation.ts`) to avoid a module-internal
  dependency; both sides must change together.
- The official-site classifier is heuristic (directory signals, title, host/name, declared
  URL). Ambiguous pages fall back to third-party evidence and LLM adjudication rather than
  automatic acceptance.
- LLM adjudication uses `deepseek-flash`; its real-page precision is measured on the audited
  sample. A HIGH promotion always requires a supplied quote and an allowed evidence class.
- The first-contact scheduler may be temporarily disabled in the test environment after
  confirming no other active/scheduled campaigns; this task did not change the environment.
- No migration, no new module and no Research V2 change were made.

## 11. SDR-016 baseline

The comparison baseline is the SDR-016 run `cmxhdva510000goswyzhi3211` for research
`cmxg6qs4p0000sgsw57fqdnw1`: 65 / 59 / 6 / 0, the distribution 4-1 / 52-2 / 3-3, the reasons
3 × `EMAIL_NOT_FOUND` + 3 × `INSUFFICIENT_EVIDENCE`, and the usage recorded in
[SDR-016 §10](SDR-016-lead-qualification-v2.md#10-pilot-baseline-and-closure-2026-12-10). Its
result rows are read-only.

## 12. Real Latvia re-pilot (2026-12-10, authorized execution note)

Run `cmxhj9nlo0000t8swkrtb71by`, research `cmxg6qs4p0000sgsw57fqdnw1`,
`contact-discovery-v2.1`, key `stage05:contact-discovery-v2.1:<researchId>`, manual trigger,
54.039 s. Research V2 was not re-run. The API process was already on the SDR-017 build; no
restart was needed. Sender account `cmwxbs8ob0000m4sw8l1jl4nj`
(`<assigned account>`, enabled, SMTP verified). No first-contact execution existed
before or after the run; no e-mail, SMTP or IMAP operation was performed.

Result: 65 processed / 61 accepted / 4 excluded / 0 technical; commercial 61 qualified,
1 not qualified (`OWN_COMPANY`, the sender's own domain), 3 unverified; contact (system
labels) 32 verified, 29 no verified contact, 4 not evaluated; operational 62 completed,
3 skipped. Site identity for accepted results: 45 official, 12 third-party, 4 mismatch.
Usage: 19 LLM calls (4 UNKNOWN evaluations, 2 skipped, 15 adjudications), 30,525 total
tokens, 0 retries; 9 pipeline Exa searches + 15 website-resolver queries; 198 pipeline
fetches + 215 website-resolver fetches.

The SDR-016 baseline result fields and usage are unchanged (the audit's
`BASELINE_RESULTS_EQUAL` and `BASELINE_USAGE_MATCH` are both true), apart from the authorized
publication flag change (`publishedAt` cleared, `supersededAt` set). The still-persisted 59-recipient
SDR-016 queue is blocked: readiness before the run reported `QUEUE_SOURCE_UNVALIDATED`;
after the new publication it reports `QUEUE_STALE`. No queue preparation was issued.

Pilot findings requiring separate correction (not changed during the pilot):

1. **Harvia false positive**: the `official-dealers` page produced 8 queue-eligible free-mail
   addresses, all marked company/HIGH; the would-be primary is a dealer address, not Harvia.
   `PARTNER_PATH` is checked after the free-mail branch in attribution.
2. **Adjudication ownership staleness**: 15 adjudicated promotions keep `ownership=uncertain`
   after `applyAdjudication`; 13 companies are affected, and 11 of them have no queue-eligible
   primary at all. The contacts are present in `contacts.emails`/`usableEmails` but the
   companies report `NO_VERIFIED_CONTACT` and are skipped by the queue.
3. **Identity over-strictness**: 4 accepted sites classified `mismatch` (company brand/
   subdomain sites) and several legitimate brand sites classified `third-party-profile`;
   company-domain contacts are then treated as page-operator and lost. The identity
   classifier needs brand-alias/subdomain/declared-domain evidence.
4. **VMS Timber**: pages 200, but the UNKNOWN verification returned an empty answer
   (`model:null`, no evidence, no retry) and the candidate moved from accepted to
   `INSUFFICIENT_EVIDENCE`; this is a technical reliability gap, not a proven mismatch.
5. **Metrics**: `contactsCompanyHigh` (121) and `validation.contacts` are recorded before the
   15 adjudication promotions; the post-adjudication metadata has 136 company-HIGH contacts.
   The persisted deterministic evidence quote is often only the address.
6. **Queue view**: the read-only `GET recipient-queue` shows the latest publication (0 new
   recipients) while First Contact correctly uses the persisted 59-recipient stale queue;
   opening the communication page can auto-prepare the new queue and must not be done before
   findings 1–2 are fixed.

Consequence: the acceptance target "no known wrong address in send-eligible recipients" is
**not met** (Harvia), and the ownership/identity defects cause material false losses. The
realization was not accepted; it was superseded by Contact Discovery V3 on 2026-12-11 (§13),
and autonomous communication remains not recommended for its historical results.

## 13. Superseded by Contact Discovery V3 (2026-12-11)

SDR-017 is **not accepted as a contact-discovery solution**. The human owner
decided to replace the V2.1 realization with a new, simpler Contact Discovery V3
module based on the successful 15-company experiment. SDR-017 is closed only as
a superseded historical realization; its findings (§12) remain the recorded
reason for the replacement.

The V2.1 code, prompts and tests were archived under
`apps/api/archive/contact-discovery-v2/`. The existing run and result rows are
preserved unchanged and remain readable, but they are **never** send-eligible:
the Communication gate accepts only `contact-discovery-v3` and validation
contract `3`. The existing 59-recipient SDR-016 queue is likewise blocked and
must not be used for new sending.

The SDR-016 baseline remains the immutable comparison dataset. No SDR-016 or
SDR-017 row, decision, metadata or usage is rewritten by this supersession.

Replacement task: [SDR-018](SDR-018-contact-discovery-v3.md).
