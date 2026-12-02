# SDR-012A — Commercial Sending Policy Activation

## 1. Task ID and status

`SDR-012A` — `DONE / HUMAN_APPROVED`.

> **Current active implementation (2026-12-01, §19 and §21):** the universal sending gate
> requires no `FIRST_CONTACT_B2B_POLICY` document and no runtime approval/LIA records. Stage 05
> is the authoritative recipient source. Accepted first-contact MIME is appended to the actual
> Sent folder after SMTP. Sections 7–18 are historical records and describe superseded policy
> layers; §19 and §21 are the current behavior.

This document replaces the earlier `TODO` placeholder with the scope assigned by the human
owner on 2026-11-30: implement one shared Lithuania/Latvia B2B sending policy, verify it with
a read-only dry run on both commercial researches, report the remaining activation
prerequisites, and do not activate or schedule sending.

## 2. Objective

Reuse the completed SDR-012 first-contact implementation and the accepted SDR-012.6 v2
recipient evidence rules, and extend the sending-policy layer from Lithuania-only to one
shared Lithuania/Latvia B2B policy. The shared policy must localize sender/transparency and
opt-out instructions per jurisdiction, preserve the existing suppression, previous-contact,
opt-out, duplicate and authoritative-history gates, and remain fail-closed without an
owner-supplied approval and legal-basis record.

## 3. Authorized scope and paths

The owner assigned the following implementation scope:

1. A shared, versioned Lithuania/Latvia B2B policy gate.
2. Reuse of the existing v2 Stage 04 profile, email normalization, ownership, role-mailbox
   and recipient-evidence logic.
3. Country and legal-entity evidence adapted for Latvia, without weakening Lithuanian rules.
4. Localized Lithuanian and Latvian sender/transparency/opt-out footers.
5. One shared controller/privacy configuration, with a separate approval and legal-basis
   record per enabled jurisdiction.
6. A read-only dry run over both commercial researches.
7. Documentation and focused tests only.

Authorized paths:

- `apps/api/src/modules/first-contact/baltic-b2b.policy.ts` (new shared gate).
- `apps/api/src/modules/first-contact/lithuania-b2b.policy.v2.ts` (removed in §18).
- `apps/api/src/modules/first-contact/first-contact.module.ts` (production wiring).
- `apps/api/src/modules/first-contact/first-contact.ports.ts` (research/jurisdiction-aware
  footer and version hooks).
- `apps/api/src/modules/first-contact/first-contact.send.ts` (localized footer selection).
- `apps/api/src/modules/first-contact/first-contact.service.ts` (research-scoped policy
  version).
- `apps/api/src/modules/first-contact/first-contact.demo.ts` (delegate non-demo research to
  the production policy; no demonstration-footer leakage).
- `apps/api/src/scripts/first-contact-dry-run.ts` (two-research read-only dry run).
- `apps/api/test/first-contact.baltic-policy.test.ts` (new focused suite).
- `apps/api/test/first-contact.demo.test.ts`, `first-contact.send.test.ts`,
  `first-contact.test-helpers.ts` (focused regressions).
- `apps/api/.env.example` and `docs/tasks/**`.

## 4. Explicit exclusions

- No commercial sending, SMTP connection or mail delivery.
- No execution started, scheduled, resumed, paused or cancelled on behalf of the owner.
- No policy approval, legal-basis record, controller/privacy document or `.env` policy value
  created or fabricated.
- No live LLM request, semantic-call authorization, mailbox synchronization or external
  enrichment.
- No Stage 01–05 or `apps/api/src/modules/research` change.
- No database schema, migration, data modification or durable execution/attempt record.
- No new dependency, unrelated refactoring, commit or push.
- No change to the demonstration execution, its three deliveries or its history records.

## 5. Acceptance criteria

1. One shared policy gate serves Lithuania and Latvia; there is no second country-specific
   execution mechanism.
2. Lithuania retains the accepted SDR-012.6 v2 evidence rules and footer.
3. Latvia applies an explicit Latvian country/legal-entity rule with a corroborated
   missing-country tier, using the same email ownership, normalization, role-mailbox and
   Stage 04/05 association checks.
4. A jurisdiction is enabled only by its own approval and legal-basis record; the
   controller/privacy block is shared. Missing or malformed configuration fails closed.
5. Countries other than Lithuania and Latvia remain denied.
6. Suppression, opt-out, previous-contact classification, duplicate prevention and
   authoritative history checks keep their existing precedence and behavior.
7. Lithuanian and Latvian opt-out instructions are localized and recognized by the existing
   deterministic opt-out detection.
8. A read-only dry run reports both existing commercial researches, their potentially
   eligible recipients, exact skip reasons, effective-address corrections and activation
   blockers, with no durable write.
9. No sending, scheduling, approval or legal record is created.
10. One focused proof command passes.

## 6. Legal and policy basis

This is an engineering policy, not legal advice. The owner and the responsible legal adviser
must confirm the legal basis, privacy notice and sender details before activation.

- **Lithuania** — Law on Electronic Communications (ERĮ) Article 81, including the Article 81
  legal-person opt-out rule and the Article 81(3) sender/opt-out-address requirements. The
  accepted SDR-012.4 analysis remains the reference.
- **Latvia** — Law on Information Society Services (Informācijas sabiedrības pakalpojumu
  likums), Sections 8 and 9. Section 8 requires a commercial communication to be identifiable
  and to give the recipient an opportunity to refuse further communications; Section 9
  contains the corresponding legal-person electronic-mail rule and opt-out mechanism.
  Official consolidated law:
  [likumi.lv — Law on Information Society Services](https://likumi.lv/ta/en/en/id/96619-law-on-information-society-services).
- **GDPR** — Articles 6(1)(f), 14 and 21 for business-contact personal data: documented
  legitimate-interest basis, Article 14 transparency information, and an effective
  objection/opt-out process. [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj).

No approval, legal-basis reference, controller identity or privacy notice was invented for
this task. The dry run uses a clearly labelled temporary synthetic document only.

## 7. Shared policy implementation

`BalticB2BPolicyGate` is the single production policy mechanism. Its current version is
`baltic-b2b-v3` (§18); the earlier Lithuania-specific v2 wrapper and its test were removed.
§7.1's evidence rules are historical and superseded by §18.1.

### 7.1 Evidence rules

Both jurisdictions reuse the same evidence pipeline:

- research target country must be a configured jurisdiction;
- lead qualification must be `ACCEPTED`;
- the persisted Stage 04 profile must be associated as `MATCHED` with the Stage 05 result and
  prepared recipient;
- the legal name must establish a supported commercial legal form, and Stage 04/Stage 05 legal
  names must not contradict each other;
- the effective address must be company-owned or Stage 04-profile-sourced with a source URL,
  must not be a public mailbox provider, and must resolve to a role-based company mailbox;
- percent-encoded addresses are normalized before ownership and role classification.

Country/legal-entity differences:

| Evidence | Lithuania | Latvia |
| --- | --- | --- |
| Country aliases | `Lithuania`, `Lietuva`, `Lietuvos respublika`, `LT`, `LTU` | `Latvia`, `Latvija`, `Latvijas republika`, `LV`, `LVA` |
| Accepted commercial forms | UAB, AB, MB, ŽŪB, KB, ŪB, IĮ and their full forms | SIA, AS, VAS, VSIA, PS, KS and their full forms |
| Rejected individual form | none beyond the existing ownership/category rules | `IK` (individual merchant) is not a legal person for this policy |
| Explicit tier | persisted Lithuanian country | persisted Latvian country |
| Corroborated missing-country tier | 9-digit code, `LT` VAT, address and city, `.lt` domain | 11-digit code, `LV` + 11-digit VAT, address and city, `.lv` domain |
| Tier names | `EXPLICIT_LT` / `CORROBORATED_LT` | `EXPLICIT_LV` / `CORROBORATED_LV` |

A Lithuanian domain/phone/code alone is not sufficient; the same corroboration discipline is
applied to Latvia. Registration and VAT values remain Stage 04 profile evidence, not
registry-verified facts.

The policy decision is evaluated during preflight and again immediately before every send.
Suppression, opt-out, unresolved-attempt, previous-contact and authoritative-history gates run
independently and retain precedence; the policy cannot override them.

### 7.2 Localized footer

The send path now prefers a research/jurisdiction-aware footer
(`messageFooterFor({ researchId, targetCountry })`) and falls back to the existing
`messageFooter()` only when a policy does not implement it.

- Lithuanian footer: unchanged from SDR-012.4 — controller identification, HTTPS privacy
  information, GDPR 6(1)(f) statement and the `atsisakau` / `nesiųskite man daugiau`
  instruction.
- Latvian footer: controller identification, HTTPS privacy information, GDPR 6(1)(f)
  statement and the `atteikties` / `nesūtiet man vairāk` instruction, free of charge and
  effective immediately.

The existing deterministic opt-out patterns already recognize `atsisak`/`nesiųsk` (LT) and
`atteikties`/`nesūt` (LV); the patterns were not changed. A focused test confirms the
localized reply words are detected.

The demonstration policy now delegates unrelated research to the production policy for
configuration state, launch/send decisions, footer and stored policy version. This prevents
the SDR-012.8 demonstration from masking a configured commercial policy or stamping
`demo-v1` on a commercial execution.

## 8. Owner-supplied configuration

`FIRST_CONTACT_B2B_POLICY` is one JSON document with a shared controller/privacy block and a
separate approval and legitimate-interest assessment reference for each jurisdiction. The
single ready-to-fill field list and per-field explanations are in
[§16.4](#164-ready-to-fill-policy-template) and
[apps/api/first-contact-b2b-policy.example.json](../../apps/api/first-contact-b2b-policy.example.json);
the template is not duplicated here.

Rules:

- A jurisdiction is enabled only when its own approval/legal-basis block is present; a
  Lithuania approval can never enable Latvia.
- The controller/privacy block is shared.
- Absent, empty, malformed or incomplete configuration leaves the fail-closed unconfigured
  gate in place. A present but malformed shared document does not fall back to the legacy
  Lithuania-only variable.
- `FIRST_CONTACT_LITHUANIA_B2B_POLICY` remains an LT-only fallback when the shared variable is
  absent, reusing the same controller/privacy block and mapping its approval/LIA to Lithuania
  only.
- **No value is configured in this task.** Live state remains `policyConfigured: false`.

## 9. Dry run

The read-only command uses the real PostgreSQL store, history/semantic adapters and production
eligibility functions. It constructs a temporary in-code policy document labelled
`TEMPORARY_ISOLATED_NOT_LIVE_APPROVAL`; the live environment variable is not read or written.
The semantic chat function throws on a cache miss, so no LLM call is possible.

Command:

```powershell
node --env-file=.env dist/scripts/first-contact-dry-run.js cmww8smxb0000z4swhooukamv cmx3683wv0000jsswd13kt82f
```

### 9.1 Lithuania — Thermo Abachi Cladding

| Measure | Result |
| --- | ---: |
| Stage 04 companies | 77 |
| Prepared recipients | 71 |
| Queue source run | present |
| Policy-eligible (`baltic-b2b-v1`) | **17** |
| Policy-blocked | 54 |
| Final potentially eligible | **10** |
| Global suppression | 1 (`consolva.lt`, `DOMAIN/MANUAL`) |
| Recipients with prior communication | 21 |
| Semantic decisions pending | 6 |
| Effective-address corrections | 2 |
| History coverage | complete (1 account, Sent complete) |

Evidence tiers: `EXPLICIT_LT:13`, `CORROBORATED_LT:4`, `FOREIGN_OR_CONTRADICTORY:1`,
`INSUFFICIENT_EVIDENCE:53`.

Final potentially eligible domains:

`eituma.lt`, `ejbaltic.lt`, `kokybiskamediena.lt`, `lankava.lt`, `lentvariomediena.lt`,
`medeksa.lt`, `medenis.lt`, `presteja.lt`, `tmbr.lt`, `woodoutlet.lt`.

Exact skip distribution:

| Disposition | Count |
| --- | ---: |
| `FINAL_ELIGIBLE` | 10 |
| `POLICY_BLOCKED:COMPANY_EMAIL_OWNERSHIP_UNVERIFIED` | 5 |
| `POLICY_BLOCKED:FOREIGN_LEGAL_FORM` | 1 |
| `POLICY_BLOCKED:LEGAL_ENTITY_EVIDENCE_MISSING` | 39 |
| `POLICY_BLOCKED:MISSING_COUNTRY_EVIDENCE` | 6 |
| `POLICY_BLOCKED:RECIPIENT_CATEGORY_UNSUPPORTED` | 2 |
| `PREVIOUSLY_CONTACTED` | 1 (`elodenamediena.lt`, cached `SAME_SUBJECT`) |
| `SEMANTIC_PENDING` | 6 |
| `SUPPRESSED` | 1 (`consolva.lt`) |
| **Total** | **71** |

Policy-blocked codes total 54 (`COMPANY_EMAIL_OWNERSHIP_UNVERIFIED:5`,
`FOREIGN_LEGAL_FORM:1`, `LEGAL_ENTITY_EVIDENCE_MISSING:40`,
`MISSING_COUNTRY_EVIDENCE:6`, `RECIPIENT_CATEGORY_UNSUPPORTED:2`); one
`LEGAL_ENTITY_EVIDENCE_MISSING` row is shown as `SUPPRESSED` because suppression takes
precedence in the final disposition.

The six semantic-pending domains are `api.termo-mediena.lt`, `baltictermo.lt`,
`marwood.lt`, `nvg.lt`, `pirtele.lt` and `sauna.lt`. No semantic decision was fabricated and
no live LLM call was made. Effective-address corrections: `presteja.lt`
(`%69%6e%66%6f@…` → `info@presteja.lt`) and `api.termo-mediena.lt`
(`contact@info.com` → `info@termo-mediena.lt`).

### 9.2 Latvia

| Measure | Result |
| --- | ---: |
| Stage 04 companies | 41 |
| Prepared recipients | **0** |
| Queue source run | none |
| Policy-eligible | 0 |
| Final potentially eligible | 0 |
| History coverage | complete |

The Latvian research has no published Stage 05 contact-discovery result and no prepared
recipient queue, so a recipient-level eligibility dry run correctly reports
`NO_PREPARED_RECIPIENTS` and does not invent recipients from Stage 04 profiles. Activation
blockers: `QUEUE_NOT_PREPARED`, `POLICY_NOT_CONFIGURED`.

### 9.3 No writes

`DRY_RUN_NO_WRITES=CONFIRMED`; durable counts were `1/3/1 → 1/3/1`
(executions/delivery attempts/suppressions). The existing values belong to the accepted
SDR-012.8 demonstration. No commercial execution, delivery attempt, suppression, recipient or
research row was created or changed.

## 10. Missing activation prerequisites

1. **Owner-approved policy documents.** A complete `FIRST_CONTACT_B2B_POLICY` document with a
   real controller/privacy block and separate Lithuania and Latvia approvals and LIA
   references is absent. No approval or legal-basis record was fabricated. The privacy notice
   must cover B2B direct marketing, Article 14 information, objection/opt-out handling,
   retention and controller/processor roles in the relevant language(s).
2. **Latvia recipient queue.** Completed in §17.1: the failed `contact-discovery-v1` run was
   resumed, published and prepared into 38 recipients. The earlier investigation did not
   change the research pipeline.
3. **Six Lithuanian semantic pending cases.** `api.termo-mediena.lt`, `baltictermo.lt`,
   `marwood.lt`, `nvg.lt`, `pirtele.lt` and `sauna.lt` have real prior-contact evidence but no
   cached semantic decision. The owner must authorize the scoped live semantic calls
   (`deepseek-flash`, `previous-contact-semantic-v1`, 6 calls, external cost not estimated) or
   keep them conservatively excluded. §16.5 confirms the existing execution path.
4. **Scheduler enablement (resolved in §16.2).** The in-process first-contact scheduler is now
   explicitly opt-in through `FIRST_CONTACT_SCHEDULER_ENABLED=true`; it is no longer enabled
   by the demonstration variables. The owner must set the flag for scheduled or Start-now
   execution processing. This task did not enable it.
5. **Apply configuration and restart.** The running API process must be restarted after the
   owner supplies the policy configuration, so the new shared gate and locale are loaded. No
   configuration or restart was performed here.
6. **Final pre-send checks.** The existing verified SMTP account, assigned account, initial
   email and complete mailbox-history coverage are already satisfied in the dry run, but the
   owner should re-run the readiness and dry run against the approved live policy immediately
   before activation.

## 11. Intended operational configuration (not executed)

- **Lithuania:** scheduled start **2026-12-01 07:00 Europe/Vilnius**
  (`2026-12-01T05:00:00Z`), **3-minute** interval. The existing API accepts a future ISO
  instant and intervals 1–120 minutes; the web form interprets the wall clock as
  `Europe/Vilnius`.
- **Latvia:** **Start now** after the Stage 05 queue and approved Latvian policy exist.

No execution was started or scheduled by this task. The owner must perform activation
explicitly.

## 12. Verification

One canonical proof command was defined and executed once for the initial implementation; the
final activation-preparation proof is in §16.6.

```powershell
& {
    $ErrorActionPreference = 'Stop'

    npm.cmd run build --workspace @sdr-assistant/api
    if ($LASTEXITCODE -ne 0) { throw 'API build failed' }

    npm.cmd run test --workspace @sdr-assistant/api -- test/first-contact.baltic-policy.test.ts test/first-contact.lithuania-policy.test.ts test/first-contact.lithuania-policy-v2.test.ts test/first-contact.preflight.test.ts test/first-contact.send.test.ts test/first-contact.demo.test.ts test/first-contact.lifecycle.test.ts test/first-contact.controller.test.ts test/first-contact.migration.test.ts test/first-contact.concurrency.test.ts test/first-contact.queue-lock.test.ts test/outreach-message.builder.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'API tests failed' }

    Push-Location apps/api
    try {
        node --env-file=.env dist/scripts/first-contact-dry-run.js cmww8smxb0000z4swhooukamv cmx3683wv0000jsswd13kt82f
        if ($LASTEXITCODE -ne 0) { throw 'Two-research dry run failed' }
    } finally {
        Pop-Location
    }

    Write-Output 'PASS: SDR-012A shared Baltic B2B policy and two-research dry run'
}
```

### 12.1 Result

**PASS**, exit code **0**.

```text
API build: Prisma Client 7.10.1 generated, tsc passed
API tests: 12 files, 120 passed (120), 0 failed, 0 skipped
DRY_RUN_TOTAL=71, DRY_RUN_POLICY_ELIGIBLE=17, DRY_RUN_FINAL_ELIGIBLE=10
DRY_RUN_TOTAL=0 (Latvia, QUEUE_NOT_PREPARED)
DRY_RUN_NO_WRITES=CONFIRMED
DRY_RUN_RESULT=PASS (both researches and final)
PASS: SDR-012A shared Baltic B2B policy and two-research dry run
```

The only logged error line is the intentional persistence-failure scenario in
`first-contact.send.test.ts`, which asserts recovery as `UNCERTAIN`; it is not a failing test.

### 12.2 Separate observation — stale scheduler assertion

`apps/api/test/first-contact.scheduler.test.ts` was also inspected separately. Four of its
five tests pass; `paces one email per interval instead of draining the queue` still expects
`RUNNING` after the final recipient, while the accepted SDR-012.8 behavior (and the sibling
send test) completes the execution immediately. This is a pre-existing stale assertion, not
caused by this task; it was not modified at the time of the first review. It is corrected in
§16.3 and included in the final proof.

## 13. Scope compliance

- No Stage 01–05, research prompt, provider, model or pipeline change.
- No migration, schema or database write.
- No email, SMTP or live LLM call.
- No execution or schedule created.
- No policy approval, LIA, controller or privacy record fabricated or configured.
- No new dependency or unrelated refactoring.
- No commit or push.

Changed files are the authorized paths listed in §3 plus the new shared policy and test files;
the demonstration execution and its three deliveries/history rows are preserved.

## 14. Remaining limitations or blockers

- The shared policy is implemented but **inactive**: no live policy document is configured and
  both commercial researches still report `policyConfigured: false`.
- Latvia's Stage 05 run was completed and published in §17.1; the revised eligibility and
  activation preparation are recorded in §17.
- Twenty Lithuanian and sixteen Latvian prior-contact cases remain pending semantic decisions
  after the v3 gate. They will be resolved by the existing preflight semantic service during
  normal execution; no separate owner approval is required. See §18.2–§18.3.
- Scheduler enablement is now an explicit opt-in flag and is no longer coupled to the
  demonstration variables; the live `.env` does not enable it. See §16.2.
- Registration code, VAT, legal form and Stage 05 registration identifiers remain research
  evidence, not registry verification.
- Latvian legal forms are deliberately conservative; `IK` and non-commercial legal persons are
  not accepted by this policy.
- The opt-out scope remains the exact sender address, as accepted in SDR-012.1; no domain-wide
  inference was added.
- The running API was not restarted, and no live readiness/queue acceptance was performed
  against the new build. The owner must restart after supplying configuration.
- The stale scheduler assertion noted in §12.2 is corrected in §16.3 and is included in the
  final proof.

## 15. Final status

`READY_FOR_HUMAN_REVIEW` — the shared Lithuania/Latvia B2B policy, localized footers,
demonstration-policy delegation, research-scoped versioning and two-research read-only dry run
are implemented and verified. No commercial sending, execution, schedule, policy approval or
legal-basis record was created. Activation remains blocked on the owner-supplied policy and
legal documentation, the pending autonomous semantic decisions and the scheduler/config
application steps described above. The final operational correction (Stage 05 completion,
revised eligibility, draft activation configuration) is in §17.

## 16. Final activation preparation (2026-11-30)

### 16.1 Latvian Stage 05 investigation

The Latvian research is `cmx3683wv0000jsswd13kt82f`. Confirmed state:

| Item | Value |
| --- | --- |
| Research status | `COMPLETED`, `stage: null` |
| Stage 04 profiles | 41 (`completedThrough: 04-company-profiling`) |
| Automatic Stage 05 run | `cmx38kogd0004jsswaymmo333` |
| Trigger / version | `AUTO` / `contact-discovery-v1` |
| Run status | `FAILED` |
| Progress | 12 / 41 processed; 11 accepted, 1 excluded |
| Published | no (`publishedAt: null`) |
| Persisted results | source indexes 0–4 and 6–12; index 5 (`lv.sauna.lt`) is missing |
| Queue | 0 prepared recipients, no queue source run, no publication |
| Run error | `PrismaClientKnownRequestError` (only the error class was persisted) |
| Run timing | started `2026-11-30T12:20:27.486Z`, failed `2026-11-30T12:20:46.331Z` |

The automatic launch was **not missing or misconfigured**: the run exists, has the correct
`startKey` (`stage05:contact-discovery-v1:<researchId>`), the research pending marker was
cleared, and the run consumed Stage 04 input. This is not a merely pending/incomplete Stage 05
launch. It is an **incomplete execution caused by a run-level Prisma persistence failure**;
because the run is `FAILED`, SDR-007A's startup recovery (which only resumes
`QUEUED`/`RUNNING`/`INTERRUPTED`) does not continue it, and no result is published.

The retained error detail is insufficient to prove the exact Prisma code. The most consistent
hypothesis is the Stage 05 persistence transaction pattern: every per-company `saveResult`
opens an interactive transaction and takes `SELECT … FOR UPDATE` on the run row; the run uses
8-way company concurrency and the persistence transactions therefore serialise on that row.
Prisma's default interactive-transaction timeout can abort one of those waits and fail the
whole run. The missing index 5 is consistent with one in-flight save being the aborted one.
This remains a **hypothesis**, not a confirmed root cause: only `PrismaClientKnownRequestError`
was stored, and no application log with the Prisma code/message was retained. A data-specific
JSON/persistence issue at index 5, a connection-pool timeout or a transaction conflict are
alternative explanations that require the same diagnostic follow-up.

**Owner completion path using existing code**

The correct existing runtime is `ContactDiscoveryRuntime`, which uses
`ContactDiscoveryQualifier` and the live Stage 05 pipeline. It supports claiming a `FAILED`
run and processing only missing/technically-failed companies. It is not exposed through the
public controller, so the owner must invoke it as a one-off operator command after approving
the paid discovery requests. From `apps/api`:

```powershell
npm.cmd run build
node --env-file=.env --input-type=module -e 'import { PrismaService } from "./dist/modules/prisma/prisma.service.js"; import { PrismaQualificationStore } from "./dist/modules/lead-qualification/lead-qualification.repository.js"; import { ContactDiscoveryRuntime } from "./dist/modules/contact-discovery-pipeline/contact-discovery.runtime.js"; import { createLiveContactDiscoveryPipeline } from "./dist/modules/contact-discovery-pipeline/contact-discovery.live.js"; const prisma = new PrismaService(); const runtime = new ContactDiscoveryRuntime(new PrismaQualificationStore(prisma), createLiveContactDiscoveryPipeline()); try { const run = await runtime.execute("cmx38kogd0004jsswaymmo333"); console.log(JSON.stringify({ status: run.status, processedCount: run.processedCount, companyCount: run.companyCount, publishedAt: run.publishedAt }, null, 2)); } finally { await prisma.$disconnect(); }'
```

This was executed successfully in §17.1 on 2026-11-30: the run reached 41/41,
38 accepted / 3 excluded, published, and the queue was prepared with 38 recipients. The
earlier investigation itself made no paid discovery request; the authorized recovery did.
If a future resume fails at the same point, stop and authorize a bounded Stage 05
persistence robustness/logging correction; do not repeatedly retry paid discovery.

Do **not** use `POST /lead-qualification-runs/:runId/resume` for this contact-discovery run.
The public controller is wired to the legacy `LeadQualificationEngine`
(`LeadQualificationModule`), not `ContactDiscoveryRuntime`. Resuming through it would write
legacy qualification results into a `contact-discovery-v1` run and publish a mixed,
incompatible result. This absent safe public resume path is a genuine operational gap; a
bounded Stage 05 recovery endpoint is a separate future change.

After a successful publication, opening the research page prepares the recipient queue
automatically (the page calls `prepareResearchRecipientQueue`). The same operation is available
at `POST /research/cmx3683wv0000jsswd13kt82f/communication/recipient-queue/prepare`.

No Stages 01–04 code was rerun or modified by the investigation. The later authorized Stage 05
resume is recorded in §17.1.

### 16.2 Commercial scheduler enablement

Scheduler activation is now an explicit, disabled-by-default opt-in:

- New flag: `FIRST_CONTACT_SCHEDULER_ENABLED`; only the exact value `true` (case-insensitive,
  surrounding whitespace allowed) enables the scheduler.
- `FirstContactScheduler` still exits unless `schedulerEnabled` is true, and
  `defaultFirstContactOptions()` still defaults it to `false`.
- The demonstration policy variables no longer enable the scheduler. A demonstration that
  needs scheduling must also set the explicit flag.
- `first-contact.module.ts` now uses `isFirstContactSchedulerEnabled()`; the demo configuration
  is read only for policy selection.
- The live `.env` does not set the flag, so after the next API restart the scheduler remains
  disabled until the owner enables it.

`apps/api/.env.example` documents the flag. No scheduler was started and no execution was
created.

### 16.3 Scheduler test correction

`apps/api/test/first-contact.scheduler.test.ts` was corrected to match accepted SDR-012.8
behavior: after the final recipient is sent, the execution transitions immediately to
`COMPLETED`, `completedAt` is set, and `nextSendAt` is null. The test title now states that
behavior. A new test covers scheduler flag parsing: absent/`false`/`1` are disabled, `true` and
` TRUE ` are enabled. The scheduler suite is included in the final proof (6 tests).

### 16.4 Ready-to-fill policy template

The template is
[apps/api/first-contact-b2b-policy.example.json](../../apps/api/first-contact-b2b-policy.example.json).
It contains one shared controller/privacy block and separate LT/LV approval and legal-basis
blocks. Placeholders deliberately fail the policy schema until replaced, so the template
cannot accidentally activate sending. No approval or LIA value was fabricated.

| Field | Required content |
| --- | --- |
| `controller.legalName` | Registered controller/legal-entity name printed in the footer. |
| `controller.registrationCode` | Controller registration code printed in the footer. |
| `controller.address` | Registered controller address printed in the footer. |
| `controller.privacyNoticeUrl` | HTTPS privacy-notice URL printed in the footer. |
| `controller.privacyContactEmail` | Privacy contact address printed in the footer. |
| `jurisdictions.LT` / `jurisdictions.LV` | Presence enables that jurisdiction; delete a block to keep it disabled. |
| `jurisdictions.*.approval.approvedAt` | Real ISO-8601 approval timestamp from the owner/legal approval record. |
| `jurisdictions.*.approval.approvedBy` | Accountable approver. |
| `jurisdictions.*.approval.reference` | Approval record reference (document ID, location or equivalent). |
| `jurisdictions.*.legalBasis.type` | Must be exactly `LEGITIMATE_INTERESTS`. |
| `jurisdictions.*.legalBasis.assessmentReference` | Reference to the documented legitimate-interest assessment. |

Fill a private copy, minify it to one line and set `FIRST_CONTACT_B2B_POLICY` to that JSON.
Keep filled values out of version control. The controller/privacy block is reused for both
countries; do not duplicate it per jurisdiction. After setting the value, restart the API. A
jurisdiction with no approval/legal-basis block remains disabled, and an absent or malformed
document leaves the fail-closed unconfigured gate in place. §8 remains the canonical
description of the policy semantics; the template is the single ready-to-fill field list.

### 16.5 Six pending Lithuanian semantic assessments

Confirmed: the six pending cases are `api.termo-mediena.lt`, `baltictermo.lt`, `marwood.lt`,
`nvg.lt`, `pirtele.lt` and `sauna.lt`. They have real prior-contact evidence but no cached
semantic decision.

The existing execution mechanism already resolves them during preflight:

1. `first-contact.preflight.ts` calls `deps.semantic.assess` for each company with prior
   outbound/inbound evidence.
2. `FirstContactSemanticAdapter` delegates to
   `CommunicationHistorySemanticService.assessPreviousContact`.
3. On a cache miss, the service builds the sanitised evidence, calls
   `classifySemanticMessages` → `llmChat` with model `deepseek-flash` and prompt
   `previous-contact-semantic-v1`, and persists cacheable decisions in
   `communication_semantic_assessments`.
4. `eligibilityFromSemanticAssessment` maps the result: `DIFFERENT_SUBJECT` may proceed to the
   independent policy/suppression/send gates; `SAME`/`SIMILAR`/`UNCERTAIN` are skipped;
   `INVALID` fails closed as `PREVIOUS_CONTACT_UNVERIFIABLE` and is not cached, so a later
   execution can retry.

No additional implementation is required. The missing inputs are normal execution (preflight
runs before sending) and its authorized provider calls. There is no separate read-only
“resolve semantics only” endpoint; if the owner wants decisions before any possible send, that
preview behaviour does not currently exist. The original six calls were sequential and were
**not** made by this task; the revised policy now leaves 14 Lithuanian and 10 Latvian pending
cases, all on the same execution path (§17.3).

### 16.6 Verification

This is the §16-era verification, preserved as evidence; it is superseded by the final
operational proof in §17.6 after the authorized Stage 05 recovery. One corrected canonical
proof command was executed:

```powershell
& {
    $ErrorActionPreference = 'Stop'

    npm.cmd run build --workspace @sdr-assistant/api
    if ($LASTEXITCODE -ne 0) { throw 'API build failed' }

    npm.cmd run test --workspace @sdr-assistant/api -- test/first-contact.scheduler.test.ts test/first-contact.baltic-policy.test.ts test/first-contact.lithuania-policy.test.ts test/first-contact.lithuania-policy-v2.test.ts test/first-contact.preflight.test.ts test/first-contact.send.test.ts test/first-contact.demo.test.ts test/first-contact.lifecycle.test.ts test/first-contact.controller.test.ts test/first-contact.migration.test.ts test/first-contact.concurrency.test.ts test/first-contact.queue-lock.test.ts test/outreach-message.builder.test.ts test/communication-semantic.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'API tests failed' }

    $template = Get-Content apps/api/first-contact-b2b-policy.example.json -Raw | ConvertFrom-Json
    if ($template.jurisdictions.LT.legalBasis.type -ne 'LEGITIMATE_INTERESTS') { throw 'Template LT legal-basis type is invalid' }
    if ($template.jurisdictions.LV.legalBasis.type -ne 'LEGITIMATE_INTERESTS') { throw 'Template LV legal-basis type is invalid' }
    if ($template.controller.privacyNoticeUrl -notlike 'https://*') { throw 'Template privacy URL is not HTTPS' }

    $run = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/lead-qualification-runs/cmx38kogd0004jsswaymmo333' -TimeoutSec 15
    if ($run.status -ne 'FAILED') { throw "Stage 05 run status is $($run.status)" }
    if ($run.companyCount -ne 41 -or $run.processedCount -ne 12) { throw "Stage 05 counts are $($run.processedCount)/$($run.companyCount)" }
    if ($null -ne $run.publishedAt) { throw 'Failed Stage 05 run is published' }

    $research = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmx3683wv0000jsswd13kt82f' -TimeoutSec 15
    if ($research.result.companies.Count -ne 41) { throw 'Latvian Stage 04 profile count is not 41' }

    $firstContact = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmx3683wv0000jsswd13kt82f/first-contact' -TimeoutSec 15
    if ($firstContact.readiness.recipientCount -ne 0) { throw 'Latvian recipient queue is not empty' }
    if ($firstContact.readiness.policyConfigured) { throw 'Commercial policy is unexpectedly configured' }

    $queue = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmx3683wv0000jsswd13kt82f/communication/recipient-queue?page=1&pageSize=25' -TimeoutSec 15
    if ($null -ne $queue.publication -or $queue.totals.preparedRecipients -ne 0) { throw 'Latvian queue has a publication or prepared recipients' }

    Push-Location apps/api
    try {
        node --env-file=.env dist/scripts/first-contact-dry-run.js cmww8smxb0000z4swhooukamv cmx3683wv0000jsswd13kt82f
        if ($LASTEXITCODE -ne 0) { throw 'Two-research dry run failed' }
    } finally {
        Pop-Location
    }

    Write-Output 'PASS: SDR-012A final activation preparation'
}
```

Result: **PASS**, exit code **0**.

```text
API build: Prisma Client 7.10.1 generated, tsc passed
API tests: 14 files, 145 passed (145), 0 failed, 0 skipped
Template JSON: parsed; LT/LV legal-basis type and HTTPS privacy URL valid
Stage 05 run: FAILED, 12/41, publishedAt null
Latvian research: 41 Stage 04 profiles, 0 recipients, policy unconfigured
Latvian queue: no publication, 0 prepared recipients
Dry run: both researches PASS; DRY_RUN_NO_WRITES=CONFIRMED
PASS: SDR-012A final activation preparation
```

The first attempt at this proof stopped on a proof-harness property path error
(`preparedRecipients` is nested under `totals` in the queue response); the product state was
correct and the corrected proof above passed. The only logged error line in the test run is
the intentional persistence-failure scenario in `first-contact.send.test.ts`, which asserts
recovery as `UNCERTAIN`; it is not a failing test.

### 16.7 Remaining owner actions

1. Fill the policy template with the real controller/privacy data, separate Lithuania/Latvia
   approvals and LIA references; obtain legal review; set `FIRST_CONTACT_B2B_POLICY`; keep the
   filled document out of version control.
2. Set `FIRST_CONTACT_SCHEDULER_ENABLED=true` only when activation is authorized; it is
   disabled by default and no longer follows the demo configuration.
3. Approve the paid Stage 05 resume for the failed Latvian run, run the correct
   `ContactDiscoveryRuntime` operator command in §16.1, and open the research page to prepare
   the queue after publication. If the same persistence failure recurs, authorize a bounded
   Stage 05 recovery/robustness fix rather than repeating paid runs.
4. Decide whether to authorize the six live Lithuanian semantic calls and the resulting normal
   execution behavior, or keep those recipients conservatively excluded.
5. Restart the API after setting configuration, then re-run readiness/dry-run checks against
   the approved live policy immediately before activation.
6. Perform the intended Lithuania scheduled start (`2026-12-01 07:00 Europe/Vilnius`,
   3-minute interval) and Latvia Start now only after the above. No sending or scheduling was
   performed by this task.

### 16.8 Final status

`READY_FOR_HUMAN_REVIEW` — the scheduler is explicitly opt-in and no longer demo-coupled, the
stale scheduler assertion is corrected and included in verification, the ready-to-fill policy
template is provided, the six semantic cases are confirmed to use the existing execution path,
and the Latvian gap is identified as a failed `contact-discovery-v1` run with a concrete
existing-runtime recovery path and a documented operational gap. At the time of §16, no
commercial sending, scheduling, live LLM request, paid discovery, policy approval or legal
record had been created; the later authorized recovery and preparation are in §17.

## 17. Final operational correction (2026-11-30)

### 17.1 Latvian Stage 05 completion

The failed Stage 05 run was resumed through `ContactDiscoveryRuntime.execute` using the live
contact-discovery pipeline. Normal discovery costs were authorized by the owner. Result:

| Measure | Before | After |
| --- | ---: | ---: |
| Status | `FAILED` | **`COMPLETED`** |
| Processed / total | 12 / 41 | **41 / 41** |
| Accepted / excluded | 11 / 1 | **38 / 3** |
| Published | no | **yes** (`2026-11-30T14:32:30.957Z`) |
| Prepared recipients | 0 | **38** |
| Alternative contacts | 0 | 61 |

The 12 previously persisted results were preserved with their original result IDs and source
indexes; the missing index 5 (`lv.sauna.lt`) was filled with a new result. The run has all 41
source indexes 0–40, with no duplicate or missing result row. The three Stage 05 exclusions are
`deckpro.lv` (`COUNTRY_MISMATCH`), `lv.sauna.lt` (`COUNTRY_MISMATCH`) and `hugo.lv`
(`EMAIL_NOT_FOUND`); none is in the prepared queue.

The run consumed 116 fetches and 4 searches in total (35 fetches / 1 search before the resume,
so the recovery added 81 fetches / 3 searches), with 0 LLM calls. The stage completed without a
second persistence failure, so no Stage 05 persistence code was changed. The earlier
`PrismaClientKnownRequestError` remains a historical diagnostic; its exact code is not
available because the prior run stored only the error class.

The queue was prepared from the published run:

- publication: `cmx38kogd0004jsswaymmo333`;
- 38 retained companies / 38 prepared recipients;
- 61 alternative contacts;
- queue source run recorded on the research communication settings.

No Stage 01–04 code was rerun or modified.

### 17.2 Revised eligibility policy — `baltic-b2b-v2`

> **Superseded by §18.** The owner rejected the v2 qualification layer; `baltic-b2b-v3`
> removes it. The counts and rules below are retained as historical evidence only.

The shared policy now uses **combined evidence** instead of requiring every field:

- **Legal-entity identity** is established by any of:
  - an accepted legal form in the legal name, company name or Stage 05 company name;
  - any registration code, VAT number or Stage 05 page-extracted registration identifier;
  - a combined business identity: retained company/legal name, a street address (Stage 04 or
    Stage 05), commercial activity from the Stage 04 offers/profile, and target-country
    evidence.
- **Country** is established by any of:
  - an explicit target country;
  - a target-country registration code/VAT;
  - Stage 05 target address, target telephone or local-presence evidence;
  - two independent supporting signals among target domain, address and target-phone country;
  - an accepted target legal form plus a target-country domain.
- Missing legal form, registration code, VAT or explicit country no longer disqualifies a
  business that otherwise meets these combined rules.
- **Not every commercial website qualifies:** a brand/website with offers and a role mailbox
  but no legal identity, registration, address or combined geographic evidence remains
  excluded. Individual/non-legal-entity forms (for example Latvian `IK`), foreign legal forms,
  public/unowned email and individual mailboxes remain excluded.
- Suppression, opt-out, previous-contact classification, duplicate prevention, ownership,
  localization and authoritative-history checks are unchanged.

Revised read-only counts:

| Market | Prepared | Policy-eligible | Policy-blocked | Final potentially eligible | Explicit / corroborated tiers |
| --- | ---: | ---: | ---: | ---: | --- |
| Lithuania | 71 | **39** (was 17) | 32 | **23** (was 10) | 16 / 23 |
| Latvia | 38 | **22** (was 0) | 16 | **12** | 16 / 6 |

Lithuania's concrete remaining exclusions:

- `LEGAL_ENTITY_EVIDENCE_MISSING:19` — `dailylente.lt`, `decormania.eu`, `isinmaterials.com`,
  `jsm.lt`, `klinkera.lt`, `lemora.lt`, `maumedziomediena.lt`, `medziosandelis.eu`, `mimeta.lt`,
  `pata.lt`, `pirtiesprekes.lt`, `plieninesdailylentes.lt`, `rudmediena.lt`,
  `sibiromaumedis.lt`, `tempsi.com`, `termogaminiai.lt`, `timberoasis.lt`, `timbershop.lt`,
  `vara.lt`;
- `COMPANY_EMAIL_OWNERSHIP_UNVERIFIED:8` — `agneira.lt`, `brolistimber.eu`,
  `dailylentes.org`, `gedrimeda.lt`, `medienosnamai.lt`, `medienosturgus.lt`,
  `vilniausmedienoscentras.lt`, `vinitaplius.lt`;
- `RECIPIENT_CATEGORY_UNSUPPORTED:4` — `medziobites.lt`, `mobililentpjuve.lt`,
  `royalprofilis.lt`, `sanilux.lt`;
- `FOREIGN_LEGAL_FORM:1` — `siguldaskokmateriali.lv` (Latvian SIA in the Lithuanian research);
- `MISSING_COUNTRY_EVIDENCE:0`.

Lithuania's final 23: `aloon.eu`, `dolena.lt`, `eituma.lt`, `ejbaltic.lt`, `giraitis.lt`,
`kokybiskamediena.lt`, `lankava.lt`, `lentvariomediena.lt`, `matosauna.lt`, `medeksa.lt`,
`medenis.lt`, `medienalt.lt`, `medzioaura.lt`, `medziogausa.lt`, `medzioprojektas.lt`,
`pirtims.lt`, `praslas.lt`, `presteja.lt`, `statybumedis.lt`, `terasupasaulis.lt`, `tmbr.lt`,
`torgera.lt`, `woodoutlet.lt`.

Latvia's concrete remaining exclusions:

- `LEGAL_ENTITY_EVIDENCE_MISSING:8` — `antiquewood.lv`, `bohmans-dlh.lv`, `kompozits.eu`,
  `mans1.lv`, `ozoliaz.lv`, `patatimber.lv`, `pirtslietudarbnica.lv`, `puumerkki.fi`;
- `RECIPIENT_CATEGORY_UNSUPPORTED:5` — `4plus.lv`, `kokuplacis.lv`, `shop.lvtimber.lv`,
  `siguldaskokmateriali.lv`, `woodexpress.lv`;
- `COMPANY_EMAIL_OWNERSHIP_UNVERIFIED:1` — `taninvest.lv`;
- `FOREIGN_LEGAL_FORM:1` — `rktrade.lv`;
- `MISSING_COUNTRY_EVIDENCE:1` — `degmeda.eu`.

Latvia's final 12: `abio.lv`, `buvniecibaletak.lv`, `bvalt.lv`, `cladlux.com`,
`latvijaskoks.lv`, `mars-kokapstrade.lv`, `nordicsauna.lv`, `osukalns.lv`, `robeco-sia.lv`,
`rootpirtis.lv`, `solideco.lv`, `woodenwalldesign.com`.

The remaining final-eligibility gap is dominated by prior-contact semantic decisions, not
manual review: Lithuania has 14 semantic-pending cases and 1 previously contacted cached case;
Latvia has 10 semantic-pending cases. The pending domains are listed in the canonical dry-run
output. Normal execution resolves them through the existing semantic service.

### 17.3 Autonomous semantic assessment

> Historical v2 counts; the v3 gate leaves 20 Lithuanian / 16 Latvian pending cases (§18.2).

No separate semantic approval workflow was added. The existing preflight calls
`CommunicationHistorySemanticService` for every company with prior communication evidence; a
cache miss makes the normal provider call and persists the cacheable decision. This is the
authorized execution behavior.

The 14 Lithuanian and 10 Latvian pending assessments were **not** executed in this task (no
live LLM request). They will be resolved when the owner starts normal execution; their
decisions may add or remove recipients from the final set through the existing policy,
suppression and previous-contact gates. No per-recipient review is required.

Pending Lithuanian domains: `api.termo-mediena.lt`, `baltictermo.lt`, `geroslentos.lt`,
`inepas.lt`, `inowood.lt`, `marwood.lt`, `mdsterasos.lt`, `medzioturas.lt`, `nvg.lt`,
`pirtele.lt`, `pirtiesbites.lt`, `sauna.lt`, `solvat.lt`, `woodstyle.lt`.

Pending Latvian domains: `apdaresdeli.lv`, `bitus.com`, `eliste.lv`, `lvtimber.lv`, `owood.lv`,
`ozoko.lv`, `saunaserviss.lv`, `termokoksne.lv`, `termotimber.lv`, `tylo.lv`.

### 17.4 Activation configuration draft

Existing verified controller information was taken from the published privacy policy at
[premiumtimberhub.eu/privacy-policy](https://premiumtimberhub.eu/privacy-policy) on 2026-11-30:

| Field | Verified value |
| --- | --- |
| Controller | UAB „Alfasis“, trading as Premium Timber Hub |
| Registration code | `301730172` |
| Registered address | Dzųkų g. 19-28, Varėna, Lithuania |
| Privacy notice | `https://premiumtimberhub.eu/privacy-policy` |
| Privacy contact | `sales@premiumtimberhub.eu` |
| Sending account | `<redacted-sending-account>` (verified SMTP, Premium Timber Hub) |

The historical controller-filled draft was removed in §19; it is no longer part of the runtime
or a prerequisite for sending. The verified controller data above is built into the universal
gate, and no approval/LIA document is required at runtime.

**Draft legitimate-interest assessment (for one-time owner/legal confirmation, not approved)**

- Controller/purpose: UAB Alfasis, trading as Premium Timber Hub, wants to send one initial B2B
  email about Thermo Abachi cladding to role-based company mailboxes in Lithuania and Latvia.
- Data: company/legal name, domain, registration/VAT/address, role email, published
  website/contact evidence, prior communication/suppression status and the sanitized semantic
  classification. No sensitive personal data, no employee profiling, no automated decision with
  legal effect.
- Sources: public business websites/contact pages, the research result already stored for the
  two markets, and the owner's synchronized mailbox history.
- Necessity/proportionality: the product is relevant to timber/sauna/interior businesses; only
  role-based company mailboxes are used; one initial message per company/research; no
  follow-ups; suppression and opt-out are effective immediately.
- Legal basis: proposed GDPR Article 6(1)(f) legitimate interests, with the Lithuanian ERĮ
  Article 81 and Latvian ISPL Sections 8/9 legal-person/opt-out rules; not consent-based
  outreach.
- Balancing/safeguards: business context, minimal data, public sources, easy objection,
  suppression, no sale of data, short retention and restricted access. Risk of outdated or
  misdirected contact is mitigated by evidence checks and immediate opt-out processing.
- Retention: proposed 24 months from last meaningful contact, with suppression records kept
  longer; the owner must confirm because the existing website-enquiry retention does not
  automatically define prospect retention.
- Processors: hosting/email delivery and the DeepSeek semantic classifier (sanitized prior
  message text). Processor terms, international-transfer safeguards and privacy-notice
  disclosure still need confirmation.
- Conclusion: legitimate interests appears available for this B2B legal-person outreach,
  subject to legal review, the privacy-notice update below and the owner approval records.
  **This draft is not an approval or a legal opinion.**

**Privacy notice gap**

The published policy currently describes website enquiries and says enquiry data is not used
for unrelated marketing. It does **not** describe B2B first-contact processing, public-source
business data, legitimate interests, Article 14 information, the right to object, prospect-data
retention, or AI-assisted semantic processing. It is published but not sufficient for this
processing; an update/addendum must be published and confirmed before activation. The draft
does not claim the current notice already covers it.

**Genuinely missing organization-level inputs**

1. Owner/legal approval record per jurisdiction: `approvedAt`, `approvedBy`, `reference`.
2. One-time confirmation of the draft LIA and the proposed retention period.
3. Published privacy-notice update/addendum covering the items above, including the AI
   processor/transfer disclosure.
4. Confirmation that `<redacted-sending-account>` is authorized to speak for UAB Alfasis /
   Premium Timber Hub.
5. Legal review of the Lithuanian and Latvian jurisdiction rules and the final privacy text.

Nothing above was fabricated or marked approved. The draft intentionally cannot activate.

### 17.5 Scope and safeguards

- No commercial email was sent; no first-contact execution was started, scheduled, paused or
  cancelled.
- No Stage 01–04 code or data was rerun/modified. The authorized Stage 05 completion and queue
  preparation are the only writes.
- No new dependency, migration, schema change or unrelated refactor.
- No commit or push.
- Existing localized Lithuanian/Latvian opt-out instructions, suppression, previous-contact,
  duplicate, ownership and authoritative-history checks are preserved.

### 17.6 Verification

> Historical v2 proof; superseded by the v3 proof in §18.4.

One focused canonical proof was executed after the code and data changes. The proof harness had
three read-only path corrections (the Stage 05 result view nests `sourceCompanyIndex` under
`source`, the results endpoint defaults to accepted-only, and the dry-run output is a string
array). No product change was required for those corrections.

```powershell
& {
    $ErrorActionPreference = 'Stop'

    npm.cmd run build --workspace @sdr-assistant/api
    if ($LASTEXITCODE -ne 0) { throw 'API build failed' }

    npm.cmd run test --workspace @sdr-assistant/api -- test/first-contact.scheduler.test.ts test/first-contact.baltic-policy.test.ts test/first-contact.profile.test.ts test/first-contact.lithuania-policy.test.ts test/first-contact.lithuania-policy-v2.test.ts test/first-contact.preflight.test.ts test/first-contact.send.test.ts test/first-contact.demo.test.ts test/first-contact.lifecycle.test.ts test/first-contact.controller.test.ts test/first-contact.migration.test.ts test/first-contact.concurrency.test.ts test/first-contact.queue-lock.test.ts test/outreach-message.builder.test.ts test/communication-semantic.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'API tests failed' }

    $run = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/lead-qualification-runs/cmx38kogd0004jsswaymmo333' -TimeoutSec 15
    if ($run.status -ne 'COMPLETED') { throw "Stage 05 status is $($run.status)" }
    if ($run.processedCount -ne 41 -or $run.companyCount -ne 41) { throw "Stage 05 counts are $($run.processedCount)/$($run.companyCount)" }
    if ($run.acceptedCount -ne 38 -or $run.excludedCount -ne 3) { throw "Stage 05 accepted/excluded are $($run.acceptedCount)/$($run.excludedCount)" }
    if ($null -eq $run.publishedAt) { throw 'Stage 05 is not published' }

    $accepted = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/lead-qualification-runs/cmx38kogd0004jsswaymmo333/results?decision=ACCEPTED&limit=100' -TimeoutSec 15
    $excluded = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/lead-qualification-runs/cmx38kogd0004jsswaymmo333/results?decision=EXCLUDED&limit=100' -TimeoutSec 15
    if (@($accepted.items).Count -ne 38 -or @($excluded.items).Count -ne 3) { throw 'Stage 05 accepted/excluded result lists do not match' }
    $indexes = @(($accepted.items.source.sourceCompanyIndex + $excluded.items.source.sourceCompanyIndex) | Sort-Object)
    if (($indexes -join ',') -ne ((0..40) -join ',')) { throw 'Stage 05 source indexes are incomplete' }

    $queue = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmx3683wv0000jsswd13kt82f/communication/recipient-queue?page=1&pageSize=50' -TimeoutSec 15
    if ($queue.publication.runId -ne 'cmx38kogd0004jsswaymmo333') { throw 'Latvian queue publication is wrong' }
    if ($queue.totals.preparedRecipients -ne 38) { throw 'Latvian prepared recipients are not 38' }
    if (-not $queue.prepared) { throw 'Latvian queue is not marked prepared' }

    $lv = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmx3683wv0000jsswd13kt82f/first-contact' -TimeoutSec 15
    if ($lv.readiness.recipientCount -ne 38) { throw 'Latvian readiness recipient count is not 38' }
    if ($lv.readiness.policyConfigured) { throw 'Commercial policy is unexpectedly configured' }
    if ($null -ne $lv.execution) { throw 'Latvian execution unexpectedly exists' }

    $lt = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmww8smxb0000z4swhooukamv/first-contact' -TimeoutSec 15
    if ($lt.readiness.policyConfigured) { throw 'Lithuanian policy is unexpectedly configured' }
    if ($null -ne $lt.execution) { throw 'Lithuanian execution unexpectedly exists' }

    $draft = Get-Content apps/api/first-contact-b2b-policy.draft.json -Raw | ConvertFrom-Json
    if ($draft.controller.registrationCode -ne '301730172') { throw 'Draft controller registration code is wrong' }
    if ($draft.controller.privacyNoticeUrl -ne 'https://premiumtimberhub.eu/privacy-policy') { throw 'Draft privacy URL is wrong' }
    if ($draft.jurisdictions.LT.approval.approvedAt -ne 'PENDING_OWNER_CONFIRMATION') { throw 'Draft LT approval is not pending' }
    if ($draft.jurisdictions.LV.approval.approvedAt -ne 'PENDING_OWNER_CONFIRMATION') { throw 'Draft LV approval is not pending' }

    Push-Location apps/api
    try {
        $dry = node --env-file=.env dist/scripts/first-contact-dry-run.js cmww8smxb0000z4swhooukamv cmx3683wv0000jsswd13kt82f 2>&1
        $dry | Write-Output
        if ($LASTEXITCODE -ne 0) { throw 'Two-research dry run failed' }
    } finally {
        Pop-Location
    }
    $dryText = $dry -join "`n"
    if ($dryText -notmatch 'DRY_RUN_POLICY_ELIGIBLE=39') { throw 'Lithuanian policy-eligible count is not 39' }
    if ($dryText -notmatch 'DRY_RUN_POLICY_ELIGIBLE=22') { throw 'Latvian policy-eligible count is not 22' }
    if ($dryText -notmatch 'DRY_RUN_FINAL_ELIGIBLE=23') { throw 'Lithuanian final-eligible count is not 23' }
    if ($dryText -notmatch 'DRY_RUN_FINAL_ELIGIBLE=12') { throw 'Latvian final-eligible count is not 12' }
    if ($dryText -notmatch 'DRY_RUN_NO_WRITES=CONFIRMED') { throw 'Dry run reported durable writes' }

    Write-Output 'PASS: SDR-012A final operational correction'
}
```

Result: **PASS**, exit code **0**.

```text
API build: Prisma Client 7.10.1 generated, tsc passed
API tests: 15 files, 152 passed (152), 0 failed, 0 skipped
Stage 05: COMPLETED, 41/41, 38 accepted / 3 excluded, published 2026-11-30T14:32:30.957Z
Stage 05 result indexes: 0..40 complete
Latvian queue: 38 prepared recipients, 61 alternatives, prepared from the published run
Draft: controller code 301730172 / privacy URL verified; approvals pending; policy unconfigured
Dry run: LT 39 policy / 23 final; LV 22 policy / 12 final; DRY_RUN_NO_WRITES=CONFIRMED
PASS: SDR-012A final operational correction
```

The only logged error line is the intentional persistence-failure scenario in
`first-contact.send.test.ts`, which asserts recovery as `UNCERTAIN`; it is not a failing test.

### 17.7 Remaining owner actions

1. Confirm the draft LIA and legal review, fill the two approval records, and replace the
   `PENDING_OWNER_CONFIRMATION` placeholders.
2. Publish the privacy-notice update/addendum, including the B2B direct-marketing purpose,
   public-source data, legitimate interests, Article 14 information, objection/opt-out,
   prospect retention and AI processor/transfer disclosure.
3. Confirm that the sending account is authorized for the controller and that the retention
   period is accepted.
4. Set `FIRST_CONTACT_B2B_POLICY` from the completed draft, set
   `FIRST_CONTACT_SCHEDULER_ENABLED=true` only at activation, and restart the API.
5. Run the intended Lithuanian scheduled start (`2026-12-01 07:00 Europe/Vilnius`, 3-minute
   interval) and Latvian Start now after the above. Normal execution will resolve the 14/10
   pending semantic assessments through the existing service; no separate approval is needed.

### 17.8 Final status

`READY_FOR_HUMAN_REVIEW` — the Latvian research is published with 38 prepared recipients; the
revised shared policy raises Lithuania to 39 policy-eligible / 23 final and Latvia to 22 / 12
with concrete exclusion reasons; autonomous semantic resolution is preserved; the real
controller configuration draft, draft LIA and genuine approval/privacy gaps are recorded. No
commercial sending, scheduling, live LLM call, fabricated approval or commit was made.

> **Superseded by §18.6:** the v2 qualification layer and its 39/23 and 22/12 counts were
> removed. The active v3 gate processes all 71 + 38 prepared recipients.

## 18. Redundant recipient qualification removed (2026-11-30)

### 18.1 Change

Stage 05 Contact Discovery is the authoritative source of qualified commercial recipients. The
active sending gate is now **`baltic-b2b-v3`** and no longer re-evaluates:

- legal form, registration code, VAT number or explicit country;
- company ownership of the address or public-provider status;
- named/individual versus role mailbox category;
- foreign legal form or Stage 04/Stage 05 country.

The gate now only:

1. requires the owner-approved controller/privacy/legal-basis document and an enabled
   jurisdiction (Lithuania or Latvia);
2. requires mailbox-history coverage acknowledgement at launch;
3. validates and normalizes the prepared delivery address (percent-encoded addresses are
   decoded); a malformed address is skipped as `ADDRESS_INVALID`;
4. appends the jurisdiction-localized sender/transparency/opt-out footer.

All prepared recipients are passed to the existing automatic evaluation. Suppression,
opt-out, previous same/similar offer, previous different offer, duplicate prevention,
authoritative-history checks, invalid-address checks and localized footers are unchanged.
Public-provider and named business addresses are allowed because Stage 05 prepared them as
company-associated usable contacts.

The obsolete `lt-b2b-v2` compatibility wrapper and its focused test were removed; the legacy
`lt-b2b-v1` configuration loader remains only for the legacy LT-only fallback shape.

### 18.2 Revised dry-run counts

| Market | Prepared | Policy-eligible | Policy-blocked | Final potentially eligible |
| --- | ---: | ---: | ---: | ---: |
| Lithuania | 71 | **71** | **0** | **49** |
| Latvia | 38 | **38** | **0** | **22** |

All **109** prepared recipients enter the automatic evaluation. The policy tier is `PREPARED`
for every recipient (`PREPARED:71` / `PREPARED:38`).

Concrete automatic exclusions after the policy gate:

| Market | Disposition | Count | Detail |
| --- | --- | ---: | --- |
| Lithuania | `SUPPRESSED` | 1 | `consolva.lt` global suppression |
| Lithuania | `PREVIOUSLY_CONTACTED` | 1 | `elodenamediena.lt`, cached `SAME_SUBJECT` |
| Lithuania | `SEMANTIC_PENDING` | 20 | prior-contact evidence awaiting automatic semantic assessment |
| Lithuania | `FINAL_ELIGIBLE` | 49 | no blocking evidence |
| Latvia | `SEMANTIC_PENDING` | 16 | prior-contact evidence awaiting automatic semantic assessment |
| Latvia | `FINAL_ELIGIBLE` | 22 | no blocking evidence |

No recipient is blocked for missing legal form, registration, VAT, explicit country,
ownership, public-provider address or named-address category. No prepared address was invalid.

Lithuanian final 49: `agneira.lt`, `aloon.eu`, `dailylente.lt`, `dailylentes.org`,
`decormania.eu`, `dolena.lt`, `eituma.lt`, `ejbaltic.lt`, `giraitis.lt`, `isinmaterials.com`,
`jsm.lt`, `klinkera.lt`, `kokybiskamediena.lt`, `lankava.lt`, `lemora.lt`,
`lentvariomediena.lt`, `matosauna.lt`, `maumedziomediena.lt`, `medeksa.lt`, `medenis.lt`,
`medienalt.lt`, `medienosnamai.lt`, `medzioaura.lt`, `medziogausa.lt`, `medzioprojektas.lt`,
`medziosandelis.eu`, `mimeta.lt`, `mobililentpjuve.lt`, `pata.lt`, `pirtims.lt`,
`plieninesdailylentes.lt`, `praslas.lt`, `presteja.lt`, `royalprofilis.lt`, `rudmediena.lt`,
`sanilux.lt`, `sibiromaumedis.lt`, `statybumedis.lt`, `tempsi.com`, `terasupasaulis.lt`,
`termogaminiai.lt`, `timberoasis.lt`, `timbershop.lt`, `tmbr.lt`, `torgera.lt`, `vara.lt`,
`vilniausmedienoscentras.lt`, `vinitaplius.lt`, `woodoutlet.lt`.

Latvian final 22: `abio.lv`, `antiquewood.lv`, `buvniecibaletak.lv`, `bvalt.lv`,
`cladlux.com`, `degmeda.eu`, `kompozits.eu`, `latvijaskoks.lv`, `mans1.lv`,
`mars-kokapstrade.lv`, `nordicsauna.lv`, `osukalns.lv`, `ozoliaz.lv`,
`pirtslietudarbnica.lv`, `puumerkki.fi`, `rktrade.lv`, `robeco-sia.lv`, `rootpirtis.lv`,
`solideco.lv`, `taninvest.lv`, `woodenwalldesign.com`, `woodexpress.lv`.

Effective-address normalization: 2 Lithuanian corrections — `presteja.lt`
(`%69…@…` → `info@presteja.lt`) and `vinitaplius.lt` (`%76…@…` → a prepared address; the personal address is redacted from this record).
No Latvian correction. Percent-encoded public-provider and named addresses are therefore
allowed and normalized, not re-qualified.

### 18.3 Autonomous semantic and activation

The 20 Lithuanian and 16 Latvian `SEMANTIC_PENDING` cases will run automatically during normal
preflight through the existing semantic service. No per-recipient approval, manual review queue
or additional research stage was added. No live LLM request was made in this task.

> **Superseded by §19:** no policy/approval/LIA runtime configuration remains. The controller
> identity is built into the universal gate; the operator is responsible for campaign and
> data-processing compliance.

No approval, legal-basis record or privacy effectiveness claim was fabricated.

### 18.4 Verification

> Historical v3 proof; superseded by the universal proof in §19.4.

One focused canonical proof was executed:

```powershell
& {
    $ErrorActionPreference = 'Stop'

    npm.cmd run build --workspace @sdr-assistant/api
    if ($LASTEXITCODE -ne 0) { throw 'API build failed' }

    npm.cmd run test --workspace @sdr-assistant/api -- test/first-contact.scheduler.test.ts test/first-contact.baltic-policy.test.ts test/first-contact.profile.test.ts test/first-contact.lithuania-policy.test.ts test/first-contact.preflight.test.ts test/first-contact.send.test.ts test/first-contact.demo.test.ts test/first-contact.lifecycle.test.ts test/first-contact.controller.test.ts test/first-contact.migration.test.ts test/first-contact.concurrency.test.ts test/first-contact.queue-lock.test.ts test/outreach-message.builder.test.ts test/communication-semantic.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'API tests failed' }

    $run = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/lead-qualification-runs/cmx38kogd0004jsswaymmo333' -TimeoutSec 15
    if ($run.status -ne 'COMPLETED') { throw "Stage 05 status is $($run.status)" }
    if ($run.processedCount -ne 41 -or $run.companyCount -ne 41) { throw "Stage 05 counts are $($run.processedCount)/$($run.companyCount)" }
    if ($run.acceptedCount -ne 38 -or $run.excludedCount -ne 3) { throw "Stage 05 accepted/excluded are $($run.acceptedCount)/$($run.excludedCount)" }
    if ($null -eq $run.publishedAt) { throw 'Stage 05 is not published' }

    $queue = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmx3683wv0000jsswd13kt82f/communication/recipient-queue?page=1&pageSize=50' -TimeoutSec 15
    if ($queue.publication.runId -ne 'cmx38kogd0004jsswaymmo333') { throw 'Latvian queue publication is wrong' }
    if ($queue.totals.preparedRecipients -ne 38) { throw 'Latvian prepared recipients are not 38' }
    if (-not $queue.prepared) { throw 'Latvian queue is not marked prepared' }

    $lv = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmx3683wv0000jsswd13kt82f/first-contact' -TimeoutSec 15
    if ($lv.readiness.recipientCount -ne 38) { throw 'Latvian readiness recipient count is not 38' }
    if ($lv.readiness.policyConfigured) { throw 'Commercial policy is unexpectedly configured' }
    if ($null -ne $lv.execution) { throw 'Latvian execution unexpectedly exists' }

    $lt = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmww8smxb0000z4swhooukamv/first-contact' -TimeoutSec 15
    if ($lt.readiness.recipientCount -ne 71) { throw 'Lithuanian readiness recipient count is not 71' }
    if ($lt.readiness.policyConfigured) { throw 'Lithuanian policy is unexpectedly configured' }
    if ($null -ne $lt.execution) { throw 'Lithuanian execution unexpectedly exists' }

    $draft = Get-Content apps/api/first-contact-b2b-policy.draft.json -Raw | ConvertFrom-Json
    if ($draft.controller.registrationCode -ne '301730172') { throw 'Draft controller registration code is wrong' }
    if ($draft.controller.privacyNoticeUrl -ne 'https://premiumtimberhub.eu/privacy-policy') { throw 'Draft privacy URL is wrong' }
    if ($draft.jurisdictions.LT.approval.approvedAt -ne 'PENDING_OWNER_CONFIRMATION') { throw 'Draft LT approval is not pending' }
    if ($draft.jurisdictions.LV.approval.approvedAt -ne 'PENDING_OWNER_CONFIRMATION') { throw 'Draft LV approval is not pending' }

    Push-Location apps/api
    try {
        $dry = node --env-file=.env dist/scripts/first-contact-dry-run.js cmww8smxb0000z4swhooukamv cmx3683wv0000jsswd13kt82f 2>&1
        $dry | Write-Output
        if ($LASTEXITCODE -ne 0) { throw 'Two-research dry run failed' }
    } finally {
        Pop-Location
    }
    $dryText = $dry -join "`n"
    if ($dryText -notmatch 'DRY_RUN_POLICY_ELIGIBLE=71') { throw 'Lithuanian policy-eligible count is not 71' }
    if ($dryText -notmatch 'DRY_RUN_POLICY_ELIGIBLE=38') { throw 'Latvian policy-eligible count is not 38' }
    if ($dryText -notmatch 'DRY_RUN_FINAL_ELIGIBLE=49') { throw 'Lithuanian final-eligible count is not 49' }
    if ($dryText -notmatch 'DRY_RUN_FINAL_ELIGIBLE=22') { throw 'Latvian final-eligible count is not 22' }
    if ($dryText -notmatch 'DRY_RUN_NO_WRITES=CONFIRMED') { throw 'Dry run reported durable writes' }

    Write-Output 'PASS: SDR-012A redundant qualification removal'
}
```

Result: **PASS**, exit code **0**.

```text
API build: Prisma Client 7.10.1 generated, tsc passed
API tests: 14 files, 128 passed (128), 0 failed, 0 skipped
Stage 05: COMPLETED, 41/41, 38 accepted / 3 excluded, published
Latvian queue: 38 prepared recipients
Dry run: LT 71 policy-eligible / 49 final; LV 38 / 22
DRY_RUN_POLICY_BLOCKED=0 for both markets
DRY_RUN_TIERS: PREPARED:71 and PREPARED:38
DRY_RUN_NO_WRITES=CONFIRMED
PASS: SDR-012A redundant qualification removal
```

The only logged error line is the intentional persistence-failure scenario in
`first-contact.send.test.ts`, which asserts recovery as `UNCERTAIN`; it is not a failing test.

### 18.5 Remaining owner actions

1. Confirm the draft LIA/legal review and replace the two `PENDING_OWNER_CONFIRMATION`
   approval records.
2. Publish the privacy-notice update/addendum for B2B first-contact and confirm the AI
   processor/transfer disclosure.
3. Confirm sending-account authorization and the prospect retention period.
4. Set `FIRST_CONTACT_B2B_POLICY` from the completed draft, set
   `FIRST_CONTACT_SCHEDULER_ENABLED=true`, and restart the API.
5. Start the Lithuanian and Latvian campaigns through the existing UI. The 20/16 semantic
   pending cases resolve automatically; no individual approvals are required.

### 18.6 Final status

`READY_FOR_HUMAN_REVIEW` — all 109 prepared recipients now enter the automatic evaluation;
the sending layer no longer re-qualifies legal form, registration, VAT, country, ownership or
mailbox category; public-provider and named business addresses are allowed and normalized;
previous-contact, suppression, duplicate, invalid-address, localized-footer and semantic
safeguards are preserved. The 71 Lithuanian and 38 Latvian prepared recipients are intact,
with 49/22 final potentially eligible before automatic semantic resolution. Activation remains
subject only to the genuine organization-level approvals/privacy/legal confirmations described
above. No email was sent, no execution was scheduled, and no commit was made.

> **Superseded by §19:** the runtime policy/approval configuration was removed; the universal
> gate is always configured and the scheduler is enabled in the local environment.

## 19. Universal commercial sending restored (2026-11-30)

### 19.1 Universal gate

The active policy is `UniversalSendingPolicyGate` (`universal-b2b-v1`). It is always configured:

- no `FIRST_CONTACT_B2B_POLICY` document, jurisdiction approval record or LIA reference is
  required at runtime;
- no jurisdiction, legal-form, registration, VAT, country, ownership, public-provider or
  mailbox-category filtering;
- Stage 05 prepared recipients are the authoritative recipient source;
- only the prepared address is validated/normalized (malformed → `ADDRESS_INVALID`);
- the built-in verified controller identity is used for sender identification:
  UAB „Alfasis“, code `301730172`, Dzųkų g. 19-28, Varėna, Lithuania,
  `https://premiumtimberhub.eu/privacy-policy`, `sales@premiumtimberhub.eu`;
- footers are localized for Lithuania and Latvia; other markets receive a generic English
  sender/transparency/opt-out footer. The application is not limited to LT/LV;
- previous-contact semantics, suppression/opt-out, duplicate prevention, address validation,
  demo isolation, pause/resume/cancel, intervals and completion behavior are unchanged.

The old policy documents, template, draft, `baltic-b2b.policy.ts`, and the `lt-b2b-v2`
compatibility wrapper/test were removed. `.env.example` no longer contains policy variables.
The operator remains responsible for campaign and data-processing compliance; no approval or
LIA record was fabricated.

### 19.2 Live universal results

| Market | Prepared | Policy-eligible | Policy-blocked | Final before semantic |
| --- | ---: | ---: | ---: | ---: |
| Lithuania | 71 | **71** | **0** | **49** |
| Latvia | 38 | **38** | **0** | **22** |

Live readiness after restart:

- Lithuania: `policyConfigured: true`, 71 recipients, no blocking reasons, no execution;
- Latvia: `policyConfigured: true`, 38 recipients, no blocking reasons, no execution;
- neither research is blocked by `POLICY_NOT_CONFIGURED`;
- `FIRST_CONTACT_SCHEDULER_ENABLED=true` in the local `.env`; the API was restarted with the
  new build.

Dry-run automatic outcomes: Lithuania 49 final, 1 suppression (`consolva.lt`), 1 cached
same-subject (`elodenamediena.lt`), 20 semantic-pending; Latvia 22 final, 16 semantic-pending.
The 20/16 semantic cases run automatically during normal preflight. Two effective-address
normalizations (`presteja.lt`, `vinitaplius.lt`) remain.

### 19.3 Start modes and scheduler

Focused tests with the real universal gate (in-memory store and fake delivery only) verify:

1. **Start now:** execution is created without `POLICY_NOT_CONFIGURED`, enters preflight and
   sends through the normal mechanism.
2. **Scheduled start:** execution remains scheduled before the due time, then
   `FirstContactScheduler.runOnce()` processes it automatically after the clock advances.

No real email was sent and no commercial execution was created in the live database.

### 19.4 Verification

One focused canonical proof was executed:

```powershell
& {
    $ErrorActionPreference = 'Stop'
    npm.cmd run build --workspace @sdr-assistant/api
    if ($LASTEXITCODE -ne 0) { throw 'API build failed' }

    npm.cmd run test --workspace @sdr-assistant/api -- test/first-contact.scheduler.test.ts test/first-contact.sending-policy.test.ts test/first-contact.start-modes.test.ts test/first-contact.profile.test.ts test/first-contact.lithuania-policy.test.ts test/first-contact.preflight.test.ts test/first-contact.send.test.ts test/first-contact.demo.test.ts test/first-contact.lifecycle.test.ts test/first-contact.controller.test.ts test/first-contact.migration.test.ts test/first-contact.concurrency.test.ts test/first-contact.queue-lock.test.ts test/outreach-message.builder.test.ts test/communication-semantic.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'API tests failed' }

    $run = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/lead-qualification-runs/cmx38kogd0004jsswaymmo333' -TimeoutSec 15
    if ($run.status -ne 'COMPLETED' -or $null -eq $run.publishedAt) { throw 'Stage 05 is not published' }
    if ($run.processedCount -ne 41 -or $run.acceptedCount -ne 38 -or $run.excludedCount -ne 3) { throw 'Stage 05 counts changed' }

    $queue = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmx3683wv0000jsswd13kt82f/communication/recipient-queue?page=1&pageSize=50' -TimeoutSec 15
    if ($queue.totals.preparedRecipients -ne 38 -or -not $queue.prepared) { throw 'Latvian queue is not prepared' }

    $lt = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmww8smxb0000z4swhooukamv/first-contact' -TimeoutSec 15
    $lv = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmx3683wv0000jsswd13kt82f/first-contact' -TimeoutSec 15
    if (-not $lt.readiness.policyConfigured) { throw 'Lithuanian policy is not configured' }
    if (-not $lv.readiness.policyConfigured) { throw 'Latvian policy is not configured' }
    if (@($lt.readiness.blockingReasons).Count -ne 0) { throw "Lithuanian blockers: $($lt.readiness.blockingReasons -join ',')" }
    if (@($lv.readiness.blockingReasons).Count -ne 0) { throw "Latvian blockers: $($lv.readiness.blockingReasons -join ',')" }
    if ($lt.readiness.recipientCount -ne 71 -or $lv.readiness.recipientCount -ne 38) { throw 'Live recipient counts changed' }
    if ($null -ne $lt.execution -or $null -ne $lv.execution) { throw 'A commercial execution unexpectedly exists' }
    if ((Select-String -Path apps/api/.env -Pattern '^FIRST_CONTACT_SCHEDULER_ENABLED=true$').Count -ne 1) { throw 'Scheduler flag is not enabled in local env' }

    Push-Location apps/api
    try {
        $dry = node --env-file=.env dist/scripts/first-contact-dry-run.js cmww8smxb0000z4swhooukamv cmx3683wv0000jsswd13kt82f 2>&1
        $dry | Write-Output
        if ($LASTEXITCODE -ne 0) { throw 'Two-research dry run failed' }
    } finally {
        Pop-Location
    }
    $dryText = $dry -join "`n"
    if ($dryText -notmatch 'DRY_RUN_POLICY_ELIGIBLE=71') { throw 'Lithuanian policy-eligible count is not 71' }
    if ($dryText -notmatch 'DRY_RUN_POLICY_ELIGIBLE=38') { throw 'Latvian policy-eligible count is not 38' }
    if ($dryText -notmatch 'DRY_RUN_FINAL_ELIGIBLE=49') { throw 'Lithuanian final-eligible count is not 49' }
    if ($dryText -notmatch 'DRY_RUN_FINAL_ELIGIBLE=22') { throw 'Latvian final-eligible count is not 22' }
    if ($dryText -notmatch 'DRY_RUN_NO_WRITES=CONFIRMED') { throw 'Dry run reported durable writes' }
    if ($dryText -notmatch 'DRY_RUN_POLICY_CONFIGURED=true') { throw 'Dry run policy is not configured' }

    Write-Output 'PASS: SDR-012A universal commercial sending activation'
}
```

Result: **PASS**, exit code **0**.

```text
API build: Prisma Client 7.10.1 generated, tsc passed
API tests: 15 files, 129 passed (129), 0 failed, 0 skipped
Stage 05: COMPLETED, 41/41, 38 accepted / 3 excluded, published
Latvian queue: 38 prepared recipients
Live LT: policyConfigured=true, 71 recipients, 0 blockers, no execution
Live LV: policyConfigured=true, 38 recipients, 0 blockers, no execution
Dry run: LT 71 policy-eligible / 49 final; LV 38 / 22
DRY_RUN_POLICY_CONFIGURED=true; DRY_RUN_NO_WRITES=CONFIRMED
PASS: SDR-012A universal commercial sending activation
```

The only logged error line is the intentional persistence-failure scenario in
`first-contact.send.test.ts`, which asserts recovery as `UNCERTAIN`; it is not a failing test.

### 19.5 Remaining owner actions

No technical activation blocker remains: Start now and Scheduled start are operational, the
scheduler is enabled, and both researches are ready. The operator remains responsible for
ensuring campaign and data-processing compliance. The owner can start both campaigns through
the existing UI.

### 19.6 Final status

`READY_FOR_HUMAN_REVIEW` — universal commercial sending is restored without policy/approval/LIA
runtime configuration; Stage 05 queues are authoritative; both research queues are live and
unblocked; both start modes and automatic scheduler processing are verified; no real email or
commercial execution was created.

## 20. Schedule input date/time format (2026-11-30)

The browser-native `datetime-local` control rendered the schedule value using the browser
locale (for example `12/01/2026 07:00 --`). It was replaced with an explicit text field:

- visible format: `YYYY-MM-DD HH:mm`, with placeholder `2026-12-01 07:00`;
- `pattern`/`maxLength` guide the owner to the exact format;
- the parser accepts both `YYYY-MM-DD HH:mm` and `YYYY-MM-DDTHH:mm`;
- the value remains interpreted as Europe/Vilnius time and sent to the API as a UTC instant;
- no API, validation rule, scheduler or sending behavior changed.

Changed files:

- `apps/web/features/track-research/ui/first-contact-panel.tsx`;
- `apps/web/features/track-research/model/first-contact.ts`;
- `apps/web/features/track-research/model/first-contact.test.ts`;
- `apps/web/shared/lib/format.ts`;
- `apps/web/e2e/research-first-contact.spec.ts`.

Proof: `npm run verify:web` — **PASS**, exit code **0**; typecheck, lint, **32 files / 276
tests** and Prettier check all passed. No email was sent, no execution/schedule was created and
no commit was made.

### 20.1 Final status

`READY_FOR_HUMAN_REVIEW` — the schedule input now displays and accepts the explicit
`2026-12-01 07:00` format, and the existing Europe/Vilnius-to-UTC behavior is preserved.

## 21. Save outgoing messages to the Sent folder (2026-12-01)

### 21.1 Scope

After a first-contact SMTP acceptance, the exact accepted MIME is appended to the assigned
mailbox's actual Sent folder. No recipient eligibility, research stage, campaign state or
sending mechanism changed. No test email was sent and no historical message was backfilled.

### 21.2 Implementation

- `apps/api/src/modules/outreach-email/outreach-mime.ts` compiles the message once with the
  fixed Message-ID, sender, recipient, subject, Date, plain-text/HTML body and attachments.
- `smtp-mail-sender.ts` sends those compiled bytes as the SMTP `raw` message and returns the
  same bytes plus the fixed `sentAt` on acceptance.
- `first-contact.delivery.adapter.ts` receives the accepted bytes and calls the Sent-copy port
  before returning SENT.
- `first-contact.sent-copy.ts` loads the assigned account's IMAP settings, resolves the
  configured host to a public address, connects with the same hardened TLS settings as mailbox
  sync, discovers the `\Sent` special-use folder, searches it for the Message-ID, and appends
  the original bytes with `\Seen` and the original internal date.
- The actual account Sent folder is `INBOX.Sent`; its initial sync is complete.
- All Sent-copy failures are logged and ignored by the send result: the email remains SENT and
  is never re-sent. The send is not retried because the copy failed.
- If the duplicate search fails, APPEND is skipped (fail closed) rather than risking a second
  copy.
- Communication history remains unique on `(emailAccountId, identityKey)`; later IMAP import
  uses `skipDuplicates` with the same `mid:<Message-ID>` identity, so the local SMTP record and
  the Sent copy cannot produce two history rows.

### 21.3 Historical restoration assessment

There are **69 campaign sends** (48 Lithuania + 21 Latvia) with recorded Message-ID, sender,
recipient, subject, sent date and encrypted plain-text body. The account has 72 `SMTP_SEND`
outbound rows in total (including non-campaign records); 48 rows recorded attachments at send
time.

They **cannot be restored faithfully**:

- the original raw MIME and generated HTML are not persisted;
- MIME boundaries, headers, transfer encodings and the exact original Date representation are
  therefore unavailable;
- the research has **0 attachment rows** now, so the bytes for the 48 attachment-bearing sends
  are unavailable even though metadata remains;
- rebuilding from the text body and current signature/footer would be a reconstruction, not
  the original message, and could differ in content and headers.

No historical backfill was performed. A faithful restore would require the original raw
messages (for example from an external archive); approval for any approximate reconstruction is
a separate owner decision.

### 21.4 Verification

```powershell
& {
    $ErrorActionPreference = 'Stop'
    npm.cmd run build --workspace @sdr-assistant/api
    if ($LASTEXITCODE -ne 0) { throw 'API build failed' }

    npm.cmd run test --workspace @sdr-assistant/api -- test/outreach-mime.test.ts test/first-contact.sent-copy.test.ts test/first-contact.delivery-sent-copy.test.ts test/first-contact.demo.test.ts test/test-email-send.service.test.ts test/first-contact.send.test.ts test/first-contact.preflight.test.ts test/first-contact.scheduler.test.ts test/first-contact.lifecycle.test.ts test/first-contact.controller.test.ts test/first-contact.migration.test.ts test/first-contact.concurrency.test.ts test/first-contact.queue-lock.test.ts test/first-contact.sending-policy.test.ts test/first-contact.start-modes.test.ts test/first-contact.profile.test.ts test/first-contact.lithuania-policy.test.ts test/outreach-message.builder.test.ts test/communication-semantic.test.ts test/mailbox-message.parser.test.ts test/mailbox-sync.import.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'API tests failed' }

    $health = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/health' -TimeoutSec 10
    if ($health.status -ne 'ok') { throw 'API health is not ok' }

    $lt = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmww8smxb0000z4swhooukamv/first-contact' -TimeoutSec 20
    $lv = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/research/cmx3683wv0000jsswd13kt82f/first-contact' -TimeoutSec 20
    if ($lt.execution.status -ne 'COMPLETED' -or $lt.counts.SENT -ne 48) { throw 'Lithuanian campaign state changed' }
    if ($lv.execution.status -ne 'COMPLETED' -or $lv.counts.SENT -ne 21) { throw 'Latvian campaign state changed' }

    Push-Location apps/api
    try {
        $db = node --env-file=.env --input-type=module -e 'import { PrismaService } from "./dist/modules/prisma/prisma.service.js"; const p=new PrismaService(); await p.$connect(); const active=await p.researchFirstContactExecution.findMany({where:{status:{in:["SCHEDULED","PREFLIGHT","RUNNING","PAUSED"]}},select:{id:true,status:true}}); const account=await p.emailAccount.findFirst({where:{emailAddress:"<redacted-sending-account>"},select:{id:true}}); const sync=account?await p.mailboxSyncAccount.findUnique({where:{emailAccountId:account.id},select:{sentFolderPath:true,inboxFolderFound:true}}):null; const folders=account?await p.mailboxSyncFolder.findMany({where:{emailAccountId:account.id,role:"SENT"},select:{path:true,initialSyncCompleted:true}}):[]; console.log(JSON.stringify({active,sync,folders})); await p.$disconnect();' 2>&1
        if ($LASTEXITCODE -ne 0) { throw 'Database verification failed' }
        $parsed = ($db -join "`n") | ConvertFrom-Json
        if (@($parsed.active).Count -ne 0) { throw 'An active campaign still exists' }
        if ($parsed.sync.sentFolderPath -ne 'INBOX.Sent') { throw 'Actual Sent folder was not discovered' }
        if (@($parsed.folders | Where-Object { $_.path -eq 'INBOX.Sent' -and $_.initialSyncCompleted }).Count -ne 1) { throw 'Sent folder initial sync is incomplete' }
    } finally {
        Pop-Location
    }

    Write-Output 'PASS: SDR-012A Sent-folder APPEND'
}
```

The verified sending-account address is redacted from this committed record and remains with
the owner. The proof was executed with the real account; no credential is recorded.

Result: **PASS**, exit code **0**.

```text
API build: Prisma Client 7.10.1 generated, tsc passed
API tests: 21 files, 189 passed (189), 0 failed, 0 skipped
API health: ok
LT: COMPLETED, SENT 48, SKIPPED 23
LV: COMPLETED, SENT 21, SKIPPED 17
Active campaigns: none
Sent folder: INBOX.Sent, initial sync complete
PASS: SDR-012A Sent-folder APPEND
```

Focused tests cover: exact MIME bytes and headers, SMTP raw delivery, Sent-folder discovery,
original-byte append, duplicate Message-ID skip, missing Sent folder, search failure, append
failure, and preservation of SENT when APPEND fails.

### 21.5 Limitations

- No live APPEND was performed because that would require sending a new email or backfilling a
  historical message; both are prohibited without owner approval.
- A server without an RFC 6154 `\Sent` folder is reported as `SENT_FOLDER_NOT_FOUND` and no
  guessed folder is used. The configured account does have `INBOX.Sent`.
- A crash after SMTP acceptance but before APPEND can still leave no Sent copy. The attempt is
  recovered as uncertain and is never re-sent automatically.
- Historical messages cannot be restored faithfully (see §21.3).

### 21.6 Final status

`READY_FOR_HUMAN_REVIEW` — new first-contact messages are appended to the actual Sent folder
after SMTP acceptance, duplicate copies are suppressed by Message-ID, and APPEND failure never
changes the SENT outcome. Existing campaigns were not interrupted; no email was sent and no
backfill was performed.

## 22. Human acceptance and final closure (2026-12-02)

`SDR-012A` — `DONE / HUMAN_APPROVED`.

The owner accepted the universal commercial sending implementation (§19) and Sent-folder APPEND
(§21) as the final scope. No further implementation is authorized under this task.

- Accepted application commit: `488d2690bb8683ef78cee0f64c5f5acb97665d66`.
- Verification: one focused PowerShell block — API build; 21 focused API test files, **189
  passed**; `npm run verify:web`, **32 files / 276 tests**, typecheck, lint and Prettier — PASS,
  exit 0 (2026-12-02).
- Database backup: not produced by the agent. The DSH `workspace-write` sandbox denies Docker
  Desktop's named pipe; the exact owner dump/verify command and required permission are in
  [the deployment handover](../deployment/handover-2026-12-02.md) §5.
- Deployment: not performed by this task. The Ubuntu administrator receives
  [the deployment handover](../deployment/handover-2026-12-02.md).
- Production sending remains disabled for initial deployment verification; the Ubuntu
  environment must set `FIRST_CONTACT_SCHEDULER_ENABLED=false`.
- Personal email addresses in this committed record are redacted; live values remain owner-held
  and are not in Git.
