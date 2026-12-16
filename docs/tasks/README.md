# Task registry

Authoritative registry for SDR Assistant implementation tasks. The root execution policy
is [AGENTS.md](../../AGENTS.md).

Only a task explicitly assigned by the human owner is active. A task document is the
authoritative statement of its objective, scope and acceptance criteria; this registry
tracks identity, status and location only.

## Lifecycle

`TODO → IN_PROGRESS → READY_FOR_HUMAN_REVIEW → DONE`

`BLOCKED` indicates a concrete obstacle preventing completion. A blocked task may resume
only after the human authorizes continuation.

Rules:

- Only a task explicitly assigned by the human is active.
- A task awaiting human review is not active.
- The agent must not select the next task independently.
- Only the human owner can authorize `DONE`.
- Completed task records must be preserved.
- The approved objective, scope and acceptance criteria must not be rewritten by the
  implementation agent. Execution notes, observed results and verification evidence may
  be appended to the assigned task document.
- Every subsequent implementation task document must contain: task ID and status;
  objective; authorized scope and paths; explicit exclusions; acceptance criteria; one
  proof command; verification result; remaining blockers or limitations.

## Tasks

| Task ID | Title | Status | Document |
| --- | --- | --- | --- |
| SDR-001 | Agent Execution Policy and Task Lifecycle | DONE | [SDR-001-agent-execution-policy.md](SDR-001-agent-execution-policy.md) |
| SDR-002 | Harness and Documentation Reconciliation | DONE | [SDR-002-harness-reconciliation.md](SDR-002-harness-reconciliation.md) |
| SDR-003 | Working Tree Inventory and Baseline Preservation | DONE | [SDR-003-baseline-preservation.md](SDR-003-baseline-preservation.md) |
| SDR-004 | Email Account Management | DONE | [SDR-004-email-account-management.md](SDR-004-email-account-management.md) |
| SDR-005 | Email Connection Testing and Account Form UX | DONE | [SDR-005-email-connection-testing.md](SDR-005-email-connection-testing.md) |
| ENV-003 | Restrict local SDR Assistant service exposure | DONE | [ENV-003-local-service-isolation.md](ENV-003-local-service-isolation.md) |
| SDR-006 | Research Data Reconciliation | DONE | [SDR-006-research-data-reconciliation.md](SDR-006-research-data-reconciliation.md) |
| SDR-006A | Final Research Result Persistence and Recovery | DONE | [SDR-006A-final-research-result-persistence.md](SDR-006A-final-research-result-persistence.md) |
| SDR-007 | Research Results Presentation | DONE | [SDR-007-research-results-presentation.md](SDR-007-research-results-presentation.md) |
| SDR-007A | Stage 05 Contact Discovery — Revised Scope | DONE / HUMAN_APPROVED | [SDR-007A-lead-qualification-contact-discovery.md](SDR-007A-lead-qualification-contact-discovery.md) |
| SDR-008 | Research Email Account Assignment | DONE / HUMAN_APPROVED | [SDR-008-research-email-account-assignment.md](SDR-008-research-email-account-assignment.md) |
| SDR-009 | Initial Email and Automatic Recipient Queue | DONE / HUMAN_APPROVED | [SDR-009-initial-email-and-recipient-queue.md](SDR-009-initial-email-and-recipient-queue.md) |
| SDR-010 | Email Composition Completion | DONE / HUMAN_APPROVED | [SDR-010-email-composition-completion.md](SDR-010-email-composition-completion.md) |
| SDR-011 | Mailbox Synchronization and Previous Communication Awareness | DONE / HUMAN_APPROVED | [SDR-011-mailbox-synchronization.md](SDR-011-mailbox-synchronization.md) |
| SDR-011.6 | Permanent Communication History | DONE / HUMAN_APPROVED | [SDR-011 §16](SDR-011-mailbox-synchronization.md#16-permanent-communication-history-and-previous-contact-contract-sdr-0116-2026-11-28) |
| SDR-011.7 | Live Communication History Activation | DONE / HUMAN_APPROVED | [SDR-011 §17](SDR-011-mailbox-synchronization.md#17-live-communication-history-activation-sdr-0117-2026-11-28) |
| SDR-011.10 | Autonomous Semantic Previous-Contact Classification | DONE / HUMAN_APPROVED | [SDR-011 §18](SDR-011-mailbox-synchronization.md#18-autonomous-semantic-previous-contact-classification-sdr-01110-2026-11-28) |
| SDR-011.11 | Final Semantic Service Acceptance | DONE / HUMAN_APPROVED | [SDR-011 §19](SDR-011-mailbox-synchronization.md#19-final-semantic-service-acceptance-sdr-01111-2026-11-28) |
| SDR-012 | First Contact Execution | DONE / HUMAN_APPROVED (technical acceptance; commercial sending not authorized) | [SDR-012-first-contact-execution.md](SDR-012-first-contact-execution.md) |
| SDR-012.1 | First Contact Execution Core | DONE / HUMAN_APPROVED | [SDR-012.1-first-contact-execution-core.md](SDR-012.1-first-contact-execution-core.md) |
| SDR-012.2 | First Contact API and Communication UI | DONE / HUMAN_APPROVED | [SDR-012.2-first-contact-api-and-communication-ui.md](SDR-012.2-first-contact-api-and-communication-ui.md) |
| SDR-012.3 | Database Deployment and Live UI Acceptance | DONE / HUMAN_APPROVED | [SDR-012.3-database-deployment-and-live-ui-acceptance.md](SDR-012.3-database-deployment-and-live-ui-acceptance.md) |
| SDR-012.4 | Lithuania B2B Sending Policy | DONE / HUMAN_APPROVED | [SDR-012.4-lithuania-b2b-sending-policy.md](SDR-012.4-lithuania-b2b-sending-policy.md) |
| SDR-012.5 | Recipient Eligibility Evidence Analysis | DONE / HUMAN_APPROVED | [SDR-012.5-recipient-eligibility-analysis.md](SDR-012.5-recipient-eligibility-analysis.md) |
| SDR-012.6 | Recipient Evidence and Normalization Corrections | DONE / HUMAN_APPROVED | [SDR-012.6-recipient-evidence-and-normalization-corrections.md](SDR-012.6-recipient-evidence-and-normalization-corrections.md) |
| SDR-012.7 | First-Contact Dry-Run Acceptance | DONE / HUMAN_APPROVED | [SDR-012.7-first-contact-dry-run-acceptance.md](SDR-012.7-first-contact-dry-run-acceptance.md) |
| SDR-012.8 | Controlled First-Contact Demonstration | DONE / HUMAN_APPROVED | [SDR-012.8-controlled-first-contact-demonstration.md](SDR-012.8-controlled-first-contact-demonstration.md) |
| SDR-012A | Commercial Sending Policy Activation | DONE / HUMAN_APPROVED | [SDR-012A-commercial-sending-policy-activation.md](SDR-012A-commercial-sending-policy-activation.md) |
| SDR-013 | Research V2 Methodology Approval and Legacy Research Isolation | DONE / HUMAN_APPROVED | [SDR-013-research-methodology-and-legacy-research-isolation.md](SDR-013-research-methodology-and-legacy-research-isolation.md) |
| SDR-014 | Module structure and dependency cleanup | DONE / HUMAN_APPROVED | [SDR-014-module-structure-and-dependency-cleanup.md](SDR-014-module-structure-and-dependency-cleanup.md) |
| SDR-015 | Research persistence, progress and results UI | DONE / HUMAN_APPROVED | [SDR-015-research-persistence-progress-and-results.md](SDR-015-research-persistence-progress-and-results.md) |
| SDR-016 | Lead Qualification V2 — Research V2 integration | DONE / HUMAN_APPROVED | [SDR-016-lead-qualification-v2.md](SDR-016-lead-qualification-v2.md) |
| SDR-017 | Contact Discovery V2 — evidence-based attribution and queue validation | SUPERSEDED | [SDR-017-contact-discovery-v2.md](SDR-017-contact-discovery-v2.md) |
| SDR-018 | Contact Discovery V3 — simple source-backed contact discovery | DONE / HUMAN_APPROVED | [SDR-018-contact-discovery-v3.md](SDR-018-contact-discovery-v3.md) |
| SDR-019 | Communication completion — product-aware repeat contact and replies | DONE / HUMAN_APPROVED | [SDR-019-communication-completion.md](SDR-019-communication-completion.md) |
| SDR-020 | Research V2 candidate loss investigation and recovery | DONE / HUMAN_APPROVED | [SDR-020-research-v2-candidate-loss.md](SDR-020-research-v2-candidate-loss.md) |
| SDR-021 | Contact Discovery rerun | DONE / HUMAN_APPROVED | [SDR-021-contact-discovery-rerun.md](SDR-021-contact-discovery-rerun.md) |
| SDR-022 | Contact Discovery provider rate-limit resilience | DONE / HUMAN_APPROVED | [SDR-022-contact-discovery-provider-rate-limit-resilience.md](SDR-022-contact-discovery-provider-rate-limit-resilience.md) |

SDR-001, SDR-002 and SDR-003 are `DONE`. SDR-004 is registered; its implementation and all
mandatory proof gates are complete, the read-only preflight and authorized database
deployment have been executed, database-backed credential/account acceptance passed, and the
human owner accepted it on 2026-11-26 — see
[SDR-004 §14](SDR-004-email-account-management.md#14-resumed-e2e-verification-human-authorized-continuation-2026-11-25),
[§15](SDR-004-email-account-management.md#15-database-migration-and-manual-acceptance-preflight-read-only-2026-11-25),
[§16](SDR-004-email-account-management.md#16-database-deployment-and-manual-acceptance-preparation-executed-2026-11-26),
[§17](SDR-004-email-account-management.md#17-database-backed-acceptance-executed-2026-11-26)
and [§18](SDR-004-email-account-management.md#18-final-human-acceptance-and-repository-preservation-2026-11-26).
SDR-004 is `DONE`. SDR-005 is `DONE`: the Playwright gate passed 28/28, the three adapter
findings were corrected and the backend proof passed 76/76, the single migration was applied
after a verified protected backup with the ten-check deployment proof passing, and the owner
completed real-provider SMTP/IMAP verification and accepted the account-list/form UX.
ENV-003 is `DONE`: the local frontend, API and PostgreSQL host port were restricted to
loopback with all 12 checks passing and all data preserved. SDR-006 was registered on
2026-11-26, executed as a read-only reconciliation, accepted by the human owner, and its
follow-up preservation and authorized cleanup were completed on the same day; it is `DONE`.
SDR-006A is registered on 2026-11-26 under a narrow Research Implementation Freeze exception
limited to research result persistence; after one failed proof, an owner-authorized correction and
guard strengthening, and a verified one-row historical recovery, it was accepted by the architect
and is `DONE` (the narrow exception is complete; the freeze remains active).

## Notes

- SDR-001 was previously blocked by unavailable shell execution; ENV-001 restored
  PowerShell execution. The human owner explicitly resumed SDR-001 and accepted it as
  `DONE` on 2026-11-25.
- SDR-002 was accepted by the human owner and is `DONE`.
- SDR-003 Phase A was accepted. ENV-002 is accepted and `DONE`; its 36-file backup was
  verified. The Phase B local checkpoint `61302c7f9c48a8d2757638271d0381d9db2951d4` is
  accepted and SDR-003 is `DONE`. The checkpoint is experimental and has not been
  validated through tests or builds. Remote push was a separate operation pending when
  this documentation commit was prepared.
- SDR-004 implementation and documentation are complete, but the task is `BLOCKED` on
  verification: the approved proof ran once and its first three gates passed
  (Prisma generation, 23 backend tests, `verify:web`), while `npm run e2e:web` failed with
  Playwright's `Error: spawn EPERM` before any test ran. Playwright needs to fork workers
  with an `ipc` channel and start its web servers with piped stdio, which the authorized
  `workspace-write` sandbox denies (see
  [docs/system/environment.md](../system/environment.md) §3). The proof must be completed
  in a suitable environment or under a separately authorized exception; it must not be
  weakened.
- The human owner authorized resuming SDR-004 **only** to complete the Playwright E2E gate,
  with Full Access for that single operation. `npm.cmd run e2e:web` was executed once and
  passed: exit code 0, 17/17 tests, 0 failed, 0 skipped, including all six email-account
  rendered scenarios. No implementation, test, Playwright configuration, research file,
  dependency, `.env` or database state changed, and the temporary E2E servers/browsers were
  terminated. SDR-004 is now `READY_FOR_HUMAN_REVIEW`; database-backed manual acceptance
  remains pending the owner's migration and encryption-key authorization. Evidence:
  [SDR-004 §14](SDR-004-email-account-management.md#14-resumed-e2e-verification-human-authorized-continuation-2026-11-25).
- A read-only database migration preflight was completed on 2026-11-25. In the inspected
  `sdr_assistant` database all 8 recorded migrations are applied with matching checksums;
  only `20261125230000_add_email_account` is pending, and it is additive (one enum, one
  table, no research table reference). Research row baseline: products 5, researches 42,
  stage 01/02/03 results 5/3/5, settings 1. No migration, backup, encryption key or `.env`
  change was made, and no process was restarted. Evidence and the proposed backup/migration
  procedure:
  [SDR-004 §15](SDR-004-email-account-management.md#15-database-migration-and-manual-acceptance-preflight-read-only-2026-11-25).
  Database-backed acceptance still requires the owner's decisions and execution.
- On 2026-11-26 the human owner authorized the deployment. The agent created a protected
  backup (`C:\Users\msmig\Projektai\_backupsForProjects\sdr-assistant-db-20261126-104437`,
  3,804,416 bytes, SHA-256 `5891a813…b8f13`), applied only the
  `20261125230000_add_email_account` migration (`migrate deploy`, exit 0; ledger 8→9
  applied, 0 failed), confirmed the six protected research tables and their deterministic
  content/schema fingerprints were unchanged, configured `EMAIL_ACCOUNT_ENCRYPTION_KEY` in
  the git-ignored `apps/api/.env` (32 bytes, canonical Base64; value never printed), and ran
  the single final proof: 7/7 checks PASS, exit code 0, ending
  `PASS: SDR-004 migration, backup, research preservation and encryption configuration verified`.
  No email account was created, no SMTP/IMAP connection was made and no application process
  was restarted. Evidence:
  [SDR-004 §16](SDR-004-email-account-management.md#16-database-deployment-and-manual-acceptance-preparation-executed-2026-11-26).
  Database-backed manual acceptance remains pending the owner's API restart and checks.
- On 2026-11-26 database-backed credential and account-management acceptance was executed
  once against the running local API and PostgreSQL: 12/12 checks PASS, exit code 0, ending
  `PASS: SDR-004 database-backed acceptance`. Encrypted persistence, plaintext absence,
  safe API responses, empty-password preservation, independent SMTP/IMAP replacement,
  enable/disable persistence and unchanged real accounts were verified; the synthetic
  account `SDR-004 acceptance test 20261126-111205` was left disabled. No implementation,
  `.env`, schema, dependency, research or process state was changed, and the temporary
  acceptance script was removed and never committed. Evidence:
  [SDR-004 §17](SDR-004-email-account-management.md#17-database-backed-acceptance-executed-2026-11-26).
- SDR-004 was accepted by the human owner on 2026-11-26 and is `DONE`. The approved 40-path
  manifest (§13 of the task document) was staged with explicit literal paths, committed as
  `feat: add encrypted email account management`, pushed to `origin main` without force-push,
  and remote `refs/heads/main` was verified with
  `git ls-remote --exit-code origin refs/heads/main`. All 21 previously excluded untracked
  research/tooling artifacts remain untouched, and the temporary acceptance proof script is
  absent. The commit hash, staged-manifest comparison and proof output are recorded in the
  completion report; SDR-005 was not registered or started.
- SDR-005 was registered on 2026-11-26 and is `BLOCKED`. Its implementation is complete and
  the single proof was executed once: Prisma generation, the API build, 69 focused backend
  tests and `verify:web` (95 web unit tests) passed; `npm run e2e:web` failed before any test
  with the documented Playwright `Error: spawn EPERM`, so the mandatory E2E gate is
  unverified. No escalation was used and the proof was not weakened. The additive
  verification migration is not applied, and no real SMTP/IMAP provider or database
  connection was made. Evidence:
  [SDR-005 §17](SDR-005-email-connection-testing.md#17-verification-result). SDR-005 is not
  `DONE`; SDR-006 was not started.
- On 2026-11-26 the human owner authorized completing SDR-005's remaining mandatory
  Playwright gate using Full Access exclusively for that verification operation. Preconditions
  confirmed unchanged implementation files (latest `2026-11-26 11:52:09`, before the original
  proof), an unmodified Playwright configuration targeting only the local mock API, free
  ports 3100/4100, and all 21 excluded artifacts. `npm.cmd run e2e:web` executed once:
  **28 tests, 24 passed, 4 failed, 0 skipped, 0 retried, exit code 1, 2.2 minutes**. The four
  failures are the account-list combined Test connections scenarios (SMTP status never
  rendered; one snapshot shows SMTP `Not tested` with IMAP `Verified`); all individual and
  sequential SDR-005 scenarios and all preserved SDR-004 scenarios passed. Per the
  authorization, no implementation, test, Playwright configuration, dependency, migration,
  `.env`, database or research change was made and no fix was attempted. Temporary E2E
  processes were cleaned up; owner processes on 3000/4000 were untouched. Evidence:
  [SDR-005 §28](SDR-005-email-connection-testing.md#28-resumed-e2e-verification-human-authorized-full-access-2026-11-26).
  SDR-005 remains `BLOCKED` and not `DONE`; SDR-006 was not started.
- On 2026-11-26 the human owner authorized a focused root-cause inspection and, only if the
  failure was exclusively in the mock API, a correction limited to
  `apps/web/e2e/mock-api.mjs`, followed by one full Playwright run under Full Access. The
  confirmed cause was the mock's connection-test handler reading the account before its
  artificial delay and later replacing the complete account with that stale snapshot, so the
  concurrent SMTP and IMAP writes lost one another. Production persistence was reviewed and
  is not vulnerable: the service writes only the requested protocol's verification fields
  with one atomic conditional `updateMany`; the frontend awaits both responses and re-fetches
  the list, so it introduces no ordering overwrite. The mock now re-reads the current account
  after the delay and merges only the requested protocol's fields; delay, failure simulation
  and concurrency are preserved. `npm.cmd run e2e:web` then passed **28/28, 0 failed, 0
  skipped, 0 retried, exit code 0, 58.8s**, including all four previously failing combined
  scenarios and all 17 preserved SDR-004 scenarios. No production code, assertion,
  Playwright configuration, dependency, migration, `.env`, database or research file was
  changed; temporary E2E processes were cleaned up. Evidence:
  [SDR-005 §29](SDR-005-email-connection-testing.md#29-concurrent-verification-lost-update-root-cause-correction-and-passing-proof-2026-11-26).
  SDR-005 is now `READY_FOR_HUMAN_REVIEW`, not `DONE`; the verification migration and
  real-provider acceptance remain pending, and SDR-006 was not started.
- On 2026-11-26 the human owner authorized a read-only focused security review of the installed
  Nodemailer 10.6.1 and ImapFlow 2.12.2 sources plus the application integration. Confirmed:
  the unconnected-socket SMTP path uses the validated IP, verifies TLS identity against the
  configured hostname, forces authentication through `verify()`/`forceAuth`, and cleans up via
  the adapter-owned socket; ImapFlow uses the validated IP, requires STARTTLS before auth when
  configured, and `verifyOnly`/`includeMailboxes: false` performs no mailbox selection or
  listing. One confirmed ImapFlow gap: a `PREAUTH` greeting under implicit TLS bypasses
  credential verification (STARTTLS rejects it). Two minor gaps: some uncommon TLS certificate
  error codes map to generic `CONNECTION_FAILED`, and a mid-flight disable does not prevent
  persistence because `enabled` is not in the conditional update. The NestJS providers and
  the atomic per-protocol conditional write were confirmed correct. No code, test,
  configuration, dependency, migration, `.env`, database or mail connection was touched and no
  test was rerun; smallest corrections are proposed for owner decision, with the PREAUTH guard
  recommended before live-provider acceptance. Evidence:
  [SDR-005 §30](SDR-005-email-connection-testing.md#30-focused-mail-adapter-security-review-read-only-2026-11-26).
  SDR-005 remains `READY_FOR_HUMAN_REVIEW`; SDR-006 was not started.
- On 2026-11-26 the human owner authorized correcting all three §30 gaps within a limited
  backend scope. Implemented: the IMAP adapter now rejects a `PREAUTH`
  `verifyOnly` connection when ImapFlow 2.12.2 leaves `greeting` undefined, using the existing
  authentication-failure classification; the TLS classifier recognizes the named OpenSSL
  certificate/CRL verification codes; and the conditional persistence now requires
  `enabled: true`, so a mid-flight disable persists nothing and returns
  `CONFIGURATION_CHANGED` while preserving the other protocol and never enabling the account.
  Seven focused tests were added. The single approved proof passed: **API build PASS; 76/76
  backend tests** (23 preserved + 53 focused), exit code 0, ending
  `PASS: SDR-005 final backend corrections`. No frontend, API contract, schema, migration,
  dependency, `.env`, database or mail-server change was made; frontend/Playwright evidence
  remains applicable and those gates were not rerun. Evidence:
  [SDR-005 §31](SDR-005-email-connection-testing.md#31-final-correctness-corrections-and-passing-backend-proof-2026-11-26).
  SDR-005 remains `READY_FOR_HUMAN_REVIEW`, not `DONE`; migration and real-provider acceptance
  remain pending; SDR-006 was not started.
- On 2026-11-26 the human owner authorized the database preflight, protected backup and
  application of the single SDR-005 migration. Preflight found 9 applied/0 unfinished/0
  rolled-back migrations, exactly one pending migration, no active research and 2 existing
  email accounts; all applied checksums matched. A 3,807,035-byte custom-format dump was
  created under
  `C:\Users\msmig\Projektai\_backupsForProjects\sdr-assistant-db-20261126-124535` with a
  restricted ACL, matching container/host SHA-256
  `76cb80af3b9bdb856c2446857aab897a8e572e3ec8a2598f7251e99a5cfd3a16`, 8 `TABLE DATA` entries,
  a successful complete archive read and no live restore. `prisma migrate deploy` applied
  only `20261126120000_add_email_account_verification` (exit 0); the ledger is now 10/10/0/0,
  the enum and six columns exist, and both existing accounts are `NOT_TESTED`/null on both
  protocols. The single compound proof passed all ten checks (exit 0) ending
  `PASS: SDR-005 migration, backup, research and email-account preservation verified`;
  research counts/fingerprints/schema metadata and the original email-account columns were
  unchanged, and the backup/env hashes remained identical. **Boundary blocker:** the API
  listens on `0.0.0.0:4000` (no `HOST` configured, no application authentication), the web app
  on `[::]:3000`, and PostgreSQL is published on all interfaces; enabled inbound node.exe
  firewall allow rules exist on the Private network, so the deployment is not demonstrably
  trusted-local. Live-provider testing must not proceed until the owner restricts the
  boundary. No application code, tests, `.env`, research or existing account configuration
  was changed and no service was restarted. Evidence:
  [SDR-005 §32](SDR-005-email-connection-testing.md#32-database-deployment-protected-backup-and-final-deployment-proof-2026-11-26).
  SDR-005 remains `READY_FOR_HUMAN_REVIEW`, not `DONE`; SDR-006 was not started.
- On 2026-11-26 the human owner authorized ENV-003 to restrict the local development
  deployment to loopback. Changes: `HOST=127.0.0.1` added to `apps/api/.env` (all other values
  unchanged), documented in `apps/api/.env.example`; web `dev` now runs
  `next dev --hostname 127.0.0.1 --port 3000`; Compose publishes
  `127.0.0.1:5433:5432`. Only the identified project dev tree and PostgreSQL container were
  restarted/recreated; the named volume `sdr-assistant_db-data` was reused. Listeners changed
  from `[::]:3000`, `0.0.0.0:4000`, wildcard `5433` to `127.0.0.1:3000`,
  `127.0.0.1:4000`, `127.0.0.1:5433`. The single 12-check proof passed (exit 0) ending
  `PASS: ENV-003 local service isolation and data preservation verified`; all 10 migrations,
  research/email fingerprints, the encryption key, all other env values and the SDR-005 backup
  were unchanged. No separate-device LAN test was performed. SDR-005 live-provider acceptance
  can now proceed under separate owner authorization. Evidence:
  [ENV-003 §7](ENV-003-local-service-isolation.md#7-verification-result).
  ENV-003 is `READY_FOR_HUMAN_REVIEW`, not `DONE`; SDR-006 was not started.
- On 2026-11-26 the human owner accepted **SDR-005** and **ENV-003** as `DONE`. At 13:19 local
  time the owner completed the combined **Test connections** action against the configured real
  account; read-only aggregate confirmation shows one enabled account with SMTP and IMAP
  `VERIFIED`, both timestamps populated and both failure codes null, plus one disabled
  synthetic account. The accepted screenshots show the initial `NOT_TESTED` states, the
  transition to `VERIFIED`, results in the edit form, the disabled account not testable from
  the list, empty password fields, and the accepted two-column layout. No account address,
  hostname, username, password, credential material or screenshot is committed. All 10
  migrations remain applied and the services remain loopback-bound. Evidence:
  [SDR-005 §34](SDR-005-email-connection-testing.md#34-final-human-acceptance-and-closure-2026-11-26)
  and [ENV-003 §9](ENV-003-local-service-isolation.md#9-final-human-acceptance-and-closure-2026-11-26).
  Remaining limitations: SMTP verification does not establish sender authorization or
  deliverability; email sending/mailbox synchronization and application authentication are not
  implemented; the boundary is the local loopback configuration; production deployment needs
  separate security preparation; the synthetic account remains disabled; encryption-key
  custody and backup retention remain owner responsibilities. SDR-006 was not started.
- SDR-006 was registered on 2026-11-26 and executed as a strictly read-only reconciliation of the
  existing research data. The single proof passed 10/10 checks, exit code 0, ending
  `PASS: SDR-006 research data inventory and preservation verified`. PostgreSQL (`sdr_assistant`)
  holds 5 products, 42 researches (37 `COMPLETED`, 3 `FAILED`, 2 `INTERRUPTED`), 5/3/5
  stage-01/02/03 rows and 2 email accounts; all 10 migrations are applied with matching checksums.
  Final company profiles are persisted in only 3 records (146 profiles) because the normal
  completion path stores no `companies`; there is no stage-04 table, so one completed run's 77
  profiles exist only in a git-ignored temp dump. All 21 previously excluded untracked artifacts
  remain byte-identical to their baseline. No database record, research artifact, application file,
  test, fixture or `.env` value changed, and no migration, research run, provider call or service
  restart occurred. The proposed cleanup was **not** executed at that point; the owner's acceptance
  and the executed follow-up are recorded in the next note. SDR-007 was not started.
  Evidence: [SDR-006](SDR-006-research-data-reconciliation.md).
- On 2026-11-26 the human owner accepted the SDR-006 inventory and authorized its follow-up:
  preserving the eight `ARCHIVE_UNIQUE_DATA` artifacts in a protected archive, and removing only
  the three named redundant derived files. Executed: archive
  `C:\Users\msmig\Projektai\_backupsForProjects\sdr-assistant-research-20261126-134911` (8 files,
  637,240 bytes, manifest SHA-256 `9ece5459…`, inheritance removed with three explicit FullControl
  grants and zero `CodexSandboxUsers` ACEs, all copies byte-identical to the originals, which were
  kept); removed `apps/api/tmp-04-summary.json`, `apps/api/tmp-inspect.json` and
  `apps/api/tmp-inspect-small-run.json` after reconfirming their classification. The remaining
  previously excluded artifacts drop from 21 to 18 and stay byte-identical; no database record,
  migration, research source, test, fixture or `.env` value changed. The single compound proof
  passed 8/8 checks, exit code 0, ending
  `PASS: SDR-006 historical data preservation and authorized cleanup verified`. The accepted
  persistence defect is recorded for a separate freeze exception; **SDR-006A — Final Research
  Result Persistence and Recovery** is proposed but not registered or started, and SDR-007 was not
  started. SDR-006 is `DONE`. Evidence:
  [SDR-006 §22–§25](SDR-006-research-data-reconciliation.md#22-historical-research-data-preservation-executed)
  and Appendix C.
- SDR-006A was registered on 2026-11-26 under a narrow Research Implementation Freeze exception
  limited to final research-result construction and persistence. Implemented: one versioned
  final-result contract (`schemaVersion: 1`, `completedThrough`, `companies`, optional `summary`
  and `resultsPerQuery`) built once and used by both the normal and the resumed completion path,
  persisted with the COMPLETED state in a single token-guarded write; a missing stage-04 result
  fails the run instead of producing a false completion; historical envelopes stay readable. Additive
  only: one new module, two completion call sites replaced, one new test file. No stage, prompt,
  provider, schema, migration or database record changed. A guarded one-row recovery procedure for
  the 77-profile file-only result is prepared but **not executed**. **First proof: FAILED** — build
  passed, then 18 tests with 12 passed and 6 failed, exit code 1, caused by six call sites in the new
  test file naming `prepareHistoricalRecovery` instead of `prepareHistoricalResultRecovery`. Per the
  task's §12 that run was not rerun, weakened or substituted; it is preserved in
  [SDR-006A §17.1](SDR-006A-final-research-result-persistence.md#171-first-approved-proof-original-run-failed-preserved)
  and Appendix B. The owner then authorized the mechanical correction, a strengthened recovery guard
  and one new proof that also runs `apps/api/test/research.result.test.ts`. **Newly approved proof:
  PASS** — build passed, **26/26 tests passed**, exit code 0, ending
  `PASS: SDR-006A final result persistence and recovery guards`. The guard now refuses any existing
  `companies` field (including a legitimate `companies: []`), a result that is not the exact
  approved pre-recovery value, a changed or already recovered row, and an unapproved target
  fingerprint; the database compare-and-set enforces the original result, and the procedure remains
  unexecuted. `docs/system/research.md` §7/§8/§11 and `README.md` were reconciled. SDR-006A is
  `READY_FOR_HUMAN_REVIEW`, not `DONE`; SDR-007 was not started. Evidence:
  [SDR-006A §17.2](SDR-006A-final-research-result-persistence.md#172-newly-approved-proof-this-follow-up)
  and Appendix C.
- On 2026-11-26 the architect accepted the SDR-006A persistence implementation and the owner
  authorized one controlled historical recovery. Executed for research
  `cmww8smxb0000z4swhooukamv`: preflight 16/16 PASS with **exact domain-set correlation** (full
  SHA-256 `7b0a44a3…165c5` on both sides); protected backup
  `C:\Users\msmig\Projektai\_backupsForProjects\sdr-assistant-db-20261126-141758` (custom dump,
  3,808,110 bytes, SHA-256 `68a9fdda…5fa71e`, 8 `TABLE DATA` entries, complete read, no restore,
  restricted ACL); one transaction with a compare-and-set predicate affected **exactly 1 row**.
  Before → after: researches 42 → 42, completed 37 → 37, records with company profiles 3 → **4**,
  profiles 146 → **223**, offers 276 → **449**. All 41 non-target research rows, all stage rows,
  products, settings, email accounts, schema metadata, the ten migrations, both artifacts, the new
  backup and the 18 excluded artifacts are unchanged; no production code changed and no service was
  restarted. Final proof 17/17 PASS, exit code 0, ending
  `PASS: SDR-006A historical research result recovery and preservation verified`; detail-API
  acceptance 10/10 (77 profiles, 173 offers, `schemaVersion: 1`, no tokens or leases, historical rows
  still readable). SDR-006A was then accepted by the architect and is `DONE`; the narrow persistence
  exception is complete, the Research Implementation Freeze remains fully active, and SDR-007 was
  not started. Final state: 42 researches, 37 completed, 4 with company profiles, 223 profiles,
  449 offers. Evidence:
  [SDR-006A §22](SDR-006A-final-research-result-persistence.md#22-controlled-historical-recovery-executed-2026-11-26)
  and §23.
- SDR-006A was accepted as `DONE` on 2026-11-26 (see previous note). Accepted decisions recorded in
  the task record: PostgreSQL is the authoritative persisted result source; new completions use
  `schemaVersion: 1`; normal and resumed execution share one construction and persistence mechanism;
  result and COMPLETED state are written atomically; a legitimate empty `companies` array is distinct
  from a missing `companies` field; historical envelopes remain unchanged except the single
  authorized recovered row; profiling diagnostics remain outside the final-result contract;
  communication data will not be embedded in research result JSON. The temporary recovery tool was
  removed; its mutation path remains documented in
  [SDR-006A Appendix D](SDR-006A-final-research-result-persistence.md#appendix-d--temporary-recovery-tool-sanitized-source).
- SDR-007 was registered on 2026-11-26. It replaces the raw research-result presentation with a
  typed research workspace (list search/filter/sort, detail Overview/Companies/Contacts, company
  offers/prices/evidence/contacts) using only the existing PostgreSQL-backed research API. The
  original approved compound proof passed `verify:web` (typecheck, lint, 138/138 unit tests,
  format check) and then hit the documented sandbox `Error: spawn EPERM` before any E2E test. The
  owner then authorized **one** Full Access `npm.cmd run e2e:web`: all 35 scenarios executed,
  **34 passed, 1 failed, 0 skipped, 1.4m, exit code 1**. The single failure was the preserved
  `app.spec.ts:135` scenario, whose global exact-text locator collided with the new Overview
  "Execution status" value. The architect accepted that diagnosis; the owner authorized correcting
  only that assertion to a deterministic locator scoped to `.research-header`, plus one more Full
  Access run. Final result: **35 passed, 0 failed, 0 skipped, 1.3m, exit code 0**. No production
  UI changed; only `apps/web/e2e/app.spec.ts` and these records changed. The earlier 138/138 unit
  evidence remains valid (`verify:web` was not rerun). SDR-007 is **READY_FOR_HUMAN_REVIEW**, not
  `DONE`. All 18 excluded artifacts remain byte-identical; no research backend, database, prompt,
  provider, dependency or `.env` change was made; the Research Implementation Freeze remains fully
  active. Evidence: [SDR-007 §11.2 and §14.4](SDR-007-research-results-presentation.md#112-owner-authorized-locator-correction-and-final-playwright-proof-2026-11-26).
  SDR-008 was not started.
- On 2026-11-26 the owner accepted the SDR-007 architecture and authorized the final Market tab,
  UX refinements, a narrow PRODUCT.md autonomous-product direction update and the agreed roadmap.
  Implemented: a read-only Market view over the existing typed result (offer/price summary metrics,
  one row per structured price, product match, currency/unit/VAT columns, comparable-only price
  sorting, textual evidence disclosure, default priced view and all-offers fallback, pagination);
  compact list/company/contact filters; a state-reflecting company chevron; identity/contacts
  primary company layout with secondary technical/evidence disclosures; compact contacts and
  source links. PRODUCT.md records the autonomous workflow, Stage 05 as planned only, no mandatory
  manual review, separate Stage 05 storage, owner-authored email, eligibility restrictions and the
  SDR-007→SDR-012 sequence; no future task was registered. The single approved compound proof
  passed: `verify:web` **153/153** unit tests (19 files), typecheck, lint and format; `e2e:web`
  **38/38** scenarios (28 preserved + 10 new), 0 failed, 0 skipped, 1.5m, exit code 0, ending
  `PASS: SDR-007 Market and final UX refinements`. No backend, database, prompt, provider,
  dependency, `.env` or communication change was made; all 18 excluded artifacts remain
  byte-identical. SDR-007 is **READY_FOR_HUMAN_REVIEW**, not `DONE`; SDR-007A and SDR-008 were not
  started. Evidence: [SDR-007 §15](SDR-007-research-results-presentation.md#15-market-view-final-ux-refinements-and-autonomous-product-direction-2026-11-26).
- On 2026-11-26 the human owner accepted SDR-007 and it is `DONE`. The accepted manifest is the
  exact 41 paths recorded in
  [SDR-007 §16.2](SDR-007-research-results-presentation.md#162-authorized-committed-manifest)
  (12 modified, 2 deleted, 27 added), including the approved PRODUCT.md autonomous direction. The
  owner accepted the minor Market filter-label clipping as non-blocking. Stage 05 qualification
  principles are recorded in
  [SDR-007 §16.3](SDR-007-research-results-presentation.md#163-input-for-sdr-007a--stage-05-qualification-principles)
  as input for SDR-007A; **SDR-007A was not registered or implemented**. Sensitivity review found
  no credentials, private research payloads or non-`.test` contact fixtures; the 18 excluded
  artifacts remained byte-identical. The manifest was committed as
  `feat: present research results and market intelligence` and `main` was pushed to `origin`
  without force; the exact commit hash and `git ls-remote --exit-code origin refs/heads/main`
  proof are in the completion report. SDR-008 was not started.
- SDR-007A was registered on 2026-11-26 as a design-only task. Its design content is complete and
  accepted in principle by the architect. The design covers the autonomous Stage 05 qualification
  flow, strict mandatory-gate decision table, target-country address/telephone rules, safe HTTPS
  website validation with SSRF protection, bounded extended contact discovery,
  programmatic-versus-LLM responsibilities, a single bounded semantic prompt, a versioned result
  contract, a two-table Prisma persistence design with idempotency/leasing/publication,
  API/frontend integration, resource limits for 2,000 companies, and a staged
  validation/implementation sequence. Read-only PostgreSQL inspection of
  `cmww8smxb0000z4swhooukamv` recorded only aggregates: 77 profiles, 173 offers, 7 priced offers,
  5 priced companies, 51 companies with email, 50 with telephone, 22 with explicit target country,
  55 missing country, 4 target-market offers and 68 companies with Stage-03/04 market
  disagreement.
- Separately authorized cleanup executed on 2026-11-26: 38 incomplete historical researches were
  deleted (33 completed without profile arrays, 3 failed, 2 interrupted), with 3 stage-01,
  1 stage-02 and 2 stage-03 dependent rows and no products, settings, email accounts or retained
  stage rows. A protected `pg_dump -Fc` backup of 3,828,210 bytes, SHA-256
  `191c235ea0d4b0b8c549bbbbe1ef26eca89aaa5b3d5ef748fe802802dd7acaf7`, was verified before deletion.
  Final database state: 4 researches, 223 company profiles, 449 offers, stage rows 2/2/3,
  products 5, settings 1, email accounts 2, no orphans, no active research or qualification runs.
  The single cleanup proof passed its first 23 checks and then failed on a proof-harness SQL
  parenthesis error; it was not rerun. One owner-authorized corrected proof then passed all 51
  database, stage, schema, source-tree and 18-artifact assertions, but failed at the final
  backup SHA-256 check because the harness resolved the absolute backup path against the
  repository root. A final authorized correction fixed the absolute/relative path handling; the
  complete proof then passed every assertion, including the backup SHA-256, 8 `TABLE DATA`
  sections and full `pg_restore` read, with exit code 0. The historical cleanup operation is
  successfully verified and its blocker is cleared. SDR-007A was `READY_FOR_HUMAN_REVIEW` before
  the later Stage 05 backend attempt recorded below; it is not `DONE` and SDR-008 was not started.
  Evidence:
  [SDR-007A §19](SDR-007A-lead-qualification-contact-discovery.md#19-historical-incomplete-research-cleanup-2026-11-26).
- Stage 05 backend implementation was attempted on 2026-11-26: an isolated API module, additive
  Prisma models/migration, read-only/independent-execution endpoints and synthetic tests were added.
  The first approved proof failed at the API build with two `TS1003` syntax errors in malformed
  `$transaction` expressions. After correction, the second authorized proof built successfully but
  failed its test phase: 40/66 tests passed and 26 failed, 0 skipped. The failures were traced to a
  test-fixture shape mismatch and an IPv4-mapped IPv6 blocklist entry that misclassified public IPv4
  addresses. After fixture and SSRF/contact-deduplication corrections, the third authorized proof
  built successfully and ran 71 tests: 68 passed, 3 failed, 0 skipped. The remaining failures were
  caused by a mixed IPv4/IPv6 `net.BlockList`; the lists were separated. The architect then reviewed
  the source and required targeted geography, discovery, gate-precedence, semantic-input,
  activity/relevance, operational-failure and duplicate-identity corrections. Those corrections
  and focused regressions were implemented; the fourth authorized proof passed **87/87 tests**,
  9/9 files, 0 skipped, exit code 0. The architect then required a final pre-pilot correctness pass
  covering geographic association, contact ownership, discovery readiness, PostgreSQL execution
  fencing, source fingerprint accounting, durable resource usage, HTTP bounds and focused
  regressions. That final pass was implemented and verified: build PASS, **99/99 tests**, 10/10
  files, 0 skipped, exit code 0. The subsequent real-PostgreSQL integration proof stopped before
  migration deployment because its temporary-database identity assertion returned empty; the
  harness query used NULL `inet_server_addr()` over a Unix socket. The container was cleaned up and
  no live database changed. The authorized corrected proof then passed: all **11 migrations**
  applied to an isolated PostgreSQL 17 container, build PASS, **99/99 synthetic tests**, and
  **5/5 real-Prisma integration tests** covering ownership fencing, concurrent starts, durable
  resume/usage, publication history and rollback. The temporary container was removed and the live
  database identity remained unchanged; the live migration is not deployed. SDR-007A is
  `READY_FOR_HUMAN_REVIEW`, not `DONE`. Evidence:
  [SDR-007A §24](SDR-007A-lead-qualification-contact-discovery.md#24-real-postgresql-integration-verification-2026-11-26).
  A second authorized isolated execution passed with the same counts and cleanup and is recorded in
  [SDR-007A §25](SDR-007A-lead-qualification-contact-discovery.md#25-authorized-repeat-postgresql-verification-2026-11-26).
- On 2026-11-26 the verified additive Stage 05 migration was deployed to the live local database
  after a verified pre-migration backup: 11/11 migrations, both tables, FKs and partial indexes
  present. Existing research/stage/product/settings/email data fingerprints remained identical, and
  the live API smoke queries returned expected results without a restart. A read-only,
  non-published three-company pilot harness exists for `dailylentes.eu`, `brolistimber.eu` and
  `decormania.eu`. The owner approved and the pilot executed once with exit code 0: all three were
  excluded (HTTP-only, parked site, target-country unconfirmed), using 1 LLM call (6,169 prompt /
  77 completion tokens), 2 Exa queries and 8 tracked page operations. No qualification run/result
  was persisted and the research fingerprints are unchanged. Pilot outcomes require human review.
  Evidence:
  [SDR-007A §27](SDR-007A-lead-qualification-contact-discovery.md#27-three-company-live-pilot-execution-2026-11-26).
- On 2026-11-27 the SDR-007A scope was revised: Stage 05 is **Contact Discovery**, not Lead
  Qualification. The existing qualification implementation remains preserved but is not the active
  scope. The 05.1.2 homepage/contact-page experiment processed all 77 profiles, reused 75 saved
  homepages, fetched 134/136 contact pages, and produced 189 unique company-email pairs, 126 newly
  discovered emails, 68 companies with telephone coverage and 51 with address coverage. Named-
  employee classification remains unclassified/uncertain because explicit name-position
  associations were not preserved. No provider, database or Stage 01–04 changes were made. Evidence:
  [SDR-007A §28](SDR-007A-lead-qualification-contact-discovery.md#28-revised-scope--stage-05-contact-discovery-0512).
- The 05.1.3 Exa-assisted run processed the 50 zero/one-email companies within budget: 50 queries,
  250 results, 83 page attempts and 7 raw new email candidates (6 after excluding a confirmed
  `name@example.com` placeholder). The raw result reports 67 companies with email and 196 unique
  pairs; the caveat and the distinction from the earlier 126 Stage-04-relative count are recorded in
  [SDR-007A §29](SDR-007A-lead-qualification-contact-discovery.md#29-0513-exa-assisted-contact-discovery-2026-11-27).
- The 05.1.4 offline consolidation produced the final contact inventory: 67 companies with email,
  195 unique company-email pairs after removing two placeholder occurrences, 98 uncertain-ownership
  contacts, 10 companies with foreign telephone codes and 7 with both local and foreign codes. No
  network, provider, database or Stage 01–04 changes were made. Real contact data remains outside
  the repository. Evidence:
  [SDR-007A §30](SDR-007A-lead-qualification-contact-discovery.md#30-0514-contact-normalization-and-consolidation-2026-11-27).
- The 05.1.5 offline final filter retained 55 companies, excluded 20 for missing usable company
  email and 2 for foreign-telephone evidence, and produced 95 communication-ready company-email
  pairs with 98 uncertain email pairs preserved separately. No HTTP/provider/database changes were
  made. Evidence:
  [SDR-007A §31](SDR-007A-lead-qualification-contact-discovery.md#31-0515-final-contact-filtering-2026-11-27).
- Stage 05 Contact Discovery V1 is integrated behind an independently callable pipeline using the
  existing run/result/lease infrastructure. Saved-evidence replay reproduces 64 retained, 128
  communication-ready, 65 partner, 11 missing-email and 2 foreign-telephone results; revised Exa
  targeting is covered separately. Build and **110/110 tests** pass without provider calls, database
  writes or schema changes. Automatic launch/frontend integration remains out of scope. Evidence:
  [SDR-007A §32](SDR-007A-lead-qualification-contact-discovery.md#32-stage-05-contact-discovery-v1-integration-2026-11-27).
- The integrated V1 live execution completed against PostgreSQL on 2026-11-27: 77/77 source
  companies, 68 retained, 133 retained-company usable pairs, 5 partner pairs, 8 missing-email and
  1 foreign-telephone exclusion, 0 technical failures, 12 Exa queries and 266 total fetches. The
  run is published and retrievable through the existing API; the original research is unchanged.
  Live results differ from the saved-evidence reference because of current pages, actual link
  selection and revised Exa eligibility. Evidence:
  [SDR-007A §33](SDR-007A-lead-qualification-contact-discovery.md#33-integrated-contact-discovery-v1-live-execution-2026-11-27).
- The research-detail Contacts tab now reads the published Stage 05 result. The existing research
  shows `Contacts 68`, 68 retained, 133 usable emails and 9 excluded; searching `bro` returns Brolis
  Timber with five usable emails, with partner contacts separated. `verify:web` (156/156 tests) and
  the focused 10/10 e2e suite pass. Evidence:
  [SDR-007A §34](SDR-007A-lead-qualification-contact-discovery.md#34-contacts-tab-using-published-stage-05-result-2026-11-27).
- The human owner accepted SDR-007A on 2026-11-27. The accepted final behaviour is Contact
  Discovery V1 with durable automatic Stage 05 launch after successful Stage 04 completion,
  bounded retry and startup recovery, and the published Contacts result. Final published totals:
  **71 retained, 6 excluded, 138 retained-usable, 5 partner, 4 missing-email, 2 foreign-phone**.
  The final orchestration proof passed 30/30 focused API tests (2 optional artifact tests skipped),
  `verify:web` 160/160, and 11/11 Playwright scenarios. SDR-007A is closed; SDR-008 was not
  started. Evidence:
  [SDR-007A §35](SDR-007A-lead-qualification-contact-discovery.md#35-final-human-acceptance-and-closure-2026-11-27).
- Historical records in `ops/current.md`, `ops/backlog.md`, `TODO.md` and `HANDOVER.md` are
  not task authorization or authoritative status.
- SDR-008 was registered and implemented on 2026-11-27. It adds a fifth **Settings** tab to the
  research detail page with only the **Email account** section: the current assignment (name,
  address, enabled state and stored SMTP/IMAP verification), assignment from enabled accounts,
  change and removal, and explicit disabled/missing/error states. Persistence is one additive
  `research_communication_settings` table/migration (one row per research, optional account
  relation, no credential column); the migration is authored and validated; at implementation
  time it was **not deployed** (the later owner-authorized deployment is recorded below). A new
  `research-communication` API module returns only
  `{ emailAccountId }`; `apps/api/src/modules/research` and Stage 01–05 were not changed. The
  existing `Communication — Planned` marker is preserved; no communication functionality,
  placeholder controls, email sending, mailbox checks or SMTP/IMAP connections were added. The
  single canonical proof passed with exit code 0: API build, **14/14** focused backend tests,
  `verify:web` **174/174** unit tests plus typecheck/lint/format, and `e2e:web` **45/45**
  scenarios (39 preserved + 6 new). All 30 pre-existing untracked artifacts remain byte-identical;
  no commit or push was performed. SDR-008 is `READY_FOR_HUMAN_REVIEW`; live migration deployment
  and live-database acceptance remain for the owner. Evidence:
  [SDR-008 §9–§11](SDR-008-research-email-account-assignment.md#9-verification-result).
- On 2026-11-27 the owner authorized the live deployment and acceptance preparation for SDR-008.
  Executed: a protected pre-migration backup at
  `C:\Users\msmig\Projektai\_backupsForProjects\sdr-assistant-db-20261127-204309`
  (2,550,159 bytes, matching container/host SHA-256 `8a9e5a50…175b79`, 10 `TABLE DATA` entries,
  protected ACL); the single pending migration `20261127170000_add_research_communication_settings`
  applied (`migrate deploy` exit 0; ledger 12/0/0; checksum matches the repository file); the
  `research_communication_settings` table, indexes and foreign keys verified. All nine full-row
  fingerprints and all counts for researches, stage results, products, settings, email accounts and
  Stage 05 runs/results were identical before and after; the published Stage 05 run and both email
  accounts are intact. The dev stack was restarted (API `127.0.0.1:4000` PID 50528, web
  `127.0.0.1:3000` PID 50404); health, the research page, the Settings tab payload and the live
  communication endpoint (`{"emailAccountId":null}`) were verified, and no account was assigned by
  the agent. SDR-008 remains `READY_FOR_HUMAN_REVIEW`; the owner's assignment and reload acceptance
  are pending. No code, test, dependency, research, provider, SMTP/IMAP, email or commit state
  changed. Evidence:
  [SDR-008 §13](SDR-008-research-email-account-assignment.md#13-live-deployment-and-acceptance-preparation--2026-11-27).
- On 2026-11-27 the human owner accepted SDR-008 as `DONE / HUMAN_APPROVED`. The owner assigned
  the real email account in the research Settings tab and confirmed that the assignment persists
  after closing and reopening the research; the read-only post-acceptance state is exactly one
  assignment row referencing an enabled account. The additive migration, protected pre-migration
  backup, deployment evidence and the single canonical proof are preserved in
  [SDR-008 §9–§14](SDR-008-research-email-account-assignment.md#9-verification-result). The
  SDR-008 scope was committed with `feat: add research email account assignment` and pushed to
  `origin main` without force; credentials, private data, `.env`, generated/build/test/log
  artifacts and the 30 pre-existing untracked artifacts were excluded. The exact commit hash,
  staged-manifest review, remote verification and final working-tree status are recorded in the
  completion report. SDR-009 was not started.
- SDR-009 was registered on 2026-11-27. It adds the research **Initial email** section (subject,
  plain-text message and save action) to the Settings tab and activates the **Communication** tab
  before Settings as a read-only prepared-recipient queue. Persistence is one additive migration:
  three nullable columns on `research_communication_settings` and a new `research_recipients`
  table whose status enum has exactly one value, `PREPARED`. The queue is prepared server-side
  during the research page render from the current published Stage 05 result, is idempotent via a
  source-run marker, selects one primary per retained company by the documented sales → general →
  individual mailbox priority with deterministic tie-breaks, preserves remaining usable addresses
  as alternatives, excludes partner/uncertain/excluded contacts, and is read with SQL search and
  pagination. The single canonical proof passed with exit code 0: API build, **44/44** focused
  backend tests, `verify:web` **194/194** unit tests plus typecheck/lint/format, and `e2e:web`
  **48/48** scenarios (45 preserved + 3 new), ending
  `PASS: SDR-009 initial email and recipient queue`. The additive migration is authored but **not
  deployed**; no email sending, SMTP/IMAP, mailbox synchronization, LLM, research rerun or
  database change occurred, all 30 pre-existing untracked artifacts remain byte-identical, and no
  commit or push was performed. SDR-009 is `READY_FOR_HUMAN_REVIEW`; live migration deployment
  and live acceptance remain for the owner. Evidence:
  [SDR-009 §9–§12](SDR-009-initial-email-and-recipient-queue.md#9-verification-result).
- On 2026-11-27 the owner authorized live deployment and acceptance preparation for SDR-009.
  Executed: preflight confirmed PostgreSQL 17.11, 12 applied/0 unfinished migrations and exactly
  the one pending SDR-009 migration, with the published Stage 05 baseline intact (71 accepted,
  138 usable pairs); a protected 2,553,127-byte custom backup was created at
  `C:\Users\msmig\Projektai\_backupsForProjects\sdr-assistant-db-20261127-215035` (container/host
  SHA-256 `6d64e077…599003`, 74 archive entries, 11 `TABLE DATA`, complete read, restricted ACL);
  `prisma migrate deploy` applied only `20261127220000_add_research_recipients` (exit 0; ledger
  13/0/0; checksum matches the repository file) and `prisma migrate status` reports up to date.
  The old dev stack was stopped and a fresh detached stack brought up (API `127.0.0.1:4000`
  PID 101888, web `127.0.0.1:3000` PID 46176; health `{"status":"ok"}`, research page 200, no
  error-level logs). All nine pre-existing table fingerprints are unchanged; the SDR-008
  assignment still references the same enabled account and the initial email remains unset. The
  live queue was prepared only through the application page render: **71 prepared primary
  recipients, 67 alternatives, 0 duplicate-skipped companies, all `PREPARED`**, 138 total usable
  pairs accounted for, no excluded/partner/uncertain contact in the queue, and Brolis Timber
  resolved to its general mailbox with four alternatives. Two further page loads left the queue
  fingerprint and marker unchanged; live browser checks confirmed the Communication and Settings
  tabs with no page errors. No code, configuration, email, SMTP/IMAP or provider action was
  taken, the owner's initial-email entry remains manual, and no commit or push was performed.
  SDR-009 remains `READY_FOR_HUMAN_REVIEW` pending human acceptance. Evidence:
  [SDR-009 §13](SDR-009-initial-email-and-recipient-queue.md#13-live-deployment-and-acceptance-preparation--2026-11-27).
- On 2026-11-27 the human owner accepted SDR-009 as `DONE / HUMAN_APPROVED` after confirming that
  the initial email settings work correctly in the live application. The accepted implementation
  proof, protected backup, applied migration, service restart, live queue verification and tab
  verification are preserved in the task record (§9, §13, §14). The closure scope is limited to
  the SDR-009 deliverables (19 modified and 15 added files: research-communication backend and
  additive migration, research/web communication entities and UI, tests, the Playwright mock and
  scenarios, and these task records), excluding credentials and `.env`, private email content,
  real contact data, the git-ignored live screenshots and rendered HTML, generated/build/test/log
  artifacts and the 30 pre-existing untracked research/tooling artifacts. The scope was committed
  with `feat: add initial email settings and automatic recipient queue` and pushed to `origin
  main` without force; the exact commit hash, staged-manifest comparison, remote verification and
  post-commit working-tree status are recorded in the completion report (a commit cannot contain
  its own hash). SDR-010 was not started.

- SDR-010 was registered and implemented on 2026-11-27. It completes the research initial-email
  composition with an optional reusable signature on each email account (name, company name,
  telephone, website link, WhatsApp link and additional text) and research-owned attachments
  (private PostgreSQL storage, filename/size list, removal, complete email preview). One additive
  migration adds six nullable `email_accounts` columns and the `research_attachments` table; it is
  **not deployed**, and the API must not be restarted before it is applied.
  `apps/api/src/modules/research` and Stage 01–05 were not changed. The single canonical proof
  passed with exit code 0:
  API build, **58/58** focused backend tests, `verify:web` **223/223** unit tests plus
  typecheck/lint/format, and `e2e:web` **51/51** scenarios (48 preserved + 3 new), ending
  `PASS: SDR-010 email composition, signatures and attachments`. `PRODUCT.md` now records the
  simplified autonomous model (one initial contact per company, no automatic follow-ups,
  communication only after a response, prior-mailbox-history awareness before outreach, immediate
  or scheduled first contact, X-minute interval, no campaign calendar, twice-daily global sync,
  per-mailbox **Check mail now**, persistent history and response statistics) and the revised
  SDR-010…SDR-013 roadmap. No email, SMTP/IMAP, mailbox synchronization, provider call, database
  change or commit occurred; all 30 pre-existing untracked artifacts remain byte-identical.
  SDR-010 is `READY_FOR_HUMAN_REVIEW`; live migration deployment and live persistence acceptance
  remain for the owner. The running `node --watch` dev API restarted when the proof built the API
  and now returns HTTP 500 for email-account reads until the additive migration is applied; the
  API must be restarted after `prisma migrate deploy` (see
  [SDR-010 §10](SDR-010-email-composition-completion.md#10-remaining-limitations-or-blockers)
  item 10). Evidence:
  [SDR-010 §8–§9](SDR-010-email-composition-completion.md#8-verification-result).

- On 2026-11-28 the local SDR-010 environment was reconciled. `prisma migrate status` reports 14
  migrations and `Database schema is up to date!`, so the additive signature/attachment migration
  is applied locally; the live API returns 200 for health and email-account reads (with the
  `signature` object), and the live edit form serves the signature inputs. The stale detached
  `npm run dev` stack from 2026-11-27 21:51 was stopped; ports 3000 and 4000 are free and no other
  `sdr-assistant` node/cmd process remains. No source, test, migration or database content was
  changed by this cleanup. The [SDR-010 §10](SDR-010-email-composition-completion.md#10-remaining-limitations-or-blockers)
  items 1 and 10 are resolved locally; SDR-010 remains `READY_FOR_HUMAN_REVIEW` pending human
  acceptance. Evidence:
  [SDR-010 §12](SDR-010-email-composition-completion.md#12-local-environment-reconciliation--2026-11-28).

- On 2026-11-28 a focused signature display-order correction was applied under SDR-010 after the
  owner's practical verification. The existing `signatureName` column is now the **closing
  greeting** (form label changed; no new field, no migration), the sender name is rendered from
  the account's existing `senderName`, and the order is closing greeting → sender name → company
  name → telephone → website → WhatsApp → additional signature text in both the signature preview
  and the complete email preview. No schema, backend or migration change was made. The single
  focused proof passed with exit code 0: web typecheck, lint, **74/74** focused web tests, format
  check and **3/3** focused Playwright scenarios, ending
  `PASS: SDR-010 signature order correction`. The full `verify:web`/`e2e:web` suites and backend
  tests were intentionally not run per the owner's scoped verification. No process on ports
  3000/4000 was started. SDR-010 remains `READY_FOR_HUMAN_REVIEW`. Evidence:
  [SDR-010 §13](SDR-010-email-composition-completion.md#13-signature-display-order-correction--2026-11-28).

- On 2026-11-28, before closing SDR-010, the owner requested and approved a focused **Send test
  email** feature. Implemented: a reusable outreach message builder and Nodemailer SMTP sender
  (`apps/api/src/modules/outreach-email`), `POST /research/:jobId/communication/test-email`, a
  validated manual recipient, saved-composition-only sending, I/O progress, an in-flight duplicate
  guard, definitive/uncertain failure reporting without automatic retry, and a separate
  `research_test_email_sends` audit table that never touches the prepared recipient queue or
  first-contact statistics. The frontend adds a Send test email control below the complete preview
  with recipient validation and result display. The additive migration
  `20261128190000_add_research_test_email_sends` was applied to the local database under explicit
  owner approval after a protected backup (2,623,584 bytes, SHA-256
  `2e87db78af551f3c6f662d3c8d5d59e4e0d4595deeba324a7f61c38e3cfd507b`, 13 `TABLE DATA` entries,
  complete archive read, restricted ACL; migration ledger 15/0/0; checksum matches the repository
  file; all baseline counts unchanged). The single focused proof passed with exit code 0: API
  build, **29/29** backend tests, web typecheck/lint, **47/47** focused web tests, format check and
  **4/4** focused Playwright scenarios, ending `PASS: SDR-010 send test email`. The proof uses a
  fake SMTP sender and the mock API only; **no real email was sent**, and the owner performs the
  first manual test. The full `verify:web`/`e2e:web` suites and unrelated backend tests were not
  run (focused scope). All 30 pre-existing untracked artifacts remain byte-identical. SDR-010
  remains `READY_FOR_HUMAN_REVIEW`; nothing was committed or pushed. Evidence:
  [SDR-010 §14](SDR-010-email-composition-completion.md#14-send-test-email--2026-11-28).

- On 2026-11-28 the human owner accepted SDR-010 as **`DONE / HUMAN_APPROVED`**. The owner
  performed a real test email send and confirmed receipt in Outlook with the correct sender name,
  subject, message formatting, signature, clickable links and attachment. Both SDR-010 migrations
  are verified applied: `20261127233000_add_signature_and_research_attachments` and
  `20261128190000_add_research_test_email_sends` (both finished, not rolled back, checksums match
  the repository files; 15 migrations, schema up to date). The acceptance, preserved evidence and
  closure scope are recorded in
  [SDR-010 §15](SDR-010-email-composition-completion.md#15-human-acceptance-and-closure--2026-11-28).
  The SDR-010 scope was committed with `feat: complete email composition and test email sending`
  and pushed to `origin main` without force; credentials and `.env`, real email content, recipient
  addresses, signature values, attachment files, screenshots, generated/build/test/log artifacts
  and the 30 pre-existing untracked research/tooling artifacts were excluded. The exact commit
  hash, staged-manifest review, remote verification and post-commit working-tree status are
  recorded in the completion report (a commit cannot contain its own hash). **SDR-011 was not
  started.**

- SDR-011 was registered on 2026-11-28 after the human owner accepted the engineering assessment
  and these product decisions: full Sent history; full Inbox metadata with a configurable 24-month
  body lookback; encrypted message bodies; no attachment content; historical communication records
  preserved independently of mailbox deletions; automatic synchronization once or twice daily,
  default twice; manual **Check mail now** per enabled account; no mailbox browsing UI at this
  stage; no new dependencies unless demonstrated necessary; the conservative company-level
  prior-contact block is an interim safeguard only; and semantic comparison of previous commercial
  subjects must be implemented before real automated first-contact sending. The task is
  `IN_PROGRESS`; persistence implementation, migration and deployment are not authorized or
  started. The bounded SDR-011.1 read-only IMAP probe completed with exit code 0 using one IMAP
  connection (total probe 1,297 ms; connection 417 ms): TLS and authentication succeeded through
  the existing infrastructure; 7 selectable folders were found; INBOX was identified by name and
  the single Sent folder by the `\Sent` extension; INBOX reported 21 messages with UIDVALIDITY
  `1790149923` / UIDNEXT `23` and Sent 87 messages with UIDVALIDITY `1790149927` / UIDNEXT `90`;
  the observed history spans `2026-09-30`–`2026-10-13`; every sampled message had a Message-ID and
  a `text/plain` part, and decoded text-part retrieval succeeded; and the SDR-010 test email
  (`SENT` at `2026-11-28T17:00:06Z`) was **not** present in the complete 87-message Sent folder,
  confirming that this provider did not place the SMTP-submitted test in Sent and that SDR-012
  must persist outbound messages locally. No message content, real address, credential or subject
  was reported; no database write, code change, migration, deployment or further provider call
  occurred. The temporary probe harness was removed. Evidence:
  [SDR-011 §8–§9](SDR-011-mailbox-synchronization.md#8-verification-result--read-only-imap-probe-2026-11-28).

- On 2026-11-28 the owner accepted the probe and authorized SDR-011.2, mailbox acquisition and
  persistence. Implemented under `apps/api/src/modules/mailbox-sync/**`: a read-only ImapFlow
  adapter, INBOX/Sent special-use discovery, full Sent import, full Inbox metadata with the
  configurable 24-month body lookback, UID/UIDVALIDITY cursors, Message-ID/synthetic identity,
  RFC 5322 threading, attachment metadata without content, decoded bodies encrypted with the
  existing AES-256-GCM envelope, per-chunk atomic cursor advancement, per-account leases and
  recovery, disabled/configuration-change guards, and deterministic safe failure codes. The
  additive migration `20261128193000_add_mailbox_sync` creates six enums and the
  `mailbox_sync_accounts`, `mailbox_sync_folders` and `communication_messages` tables; it is
  authored but **not deployed**. There is no scheduler, manual endpoint, mailbox UI, association,
  previous-contact analysis, semantic/LLM call, sending or IMAP modification. The single canonical
  proof passed with exit code 0: API build and **42/42** focused tests across four files, covering
  initial/incremental/repeated import, UID gaps, UIDVALIDITY resets, interruption/recovery,
  deduplication/threading, plain/HTML/multipart bodies, attachment metadata, encryption,
  missing content, atomic commit failure, mid-run disable/configuration change, leases and
  per-account isolation. All tests use synthetic `.test` mailboxes and a fake IMAP reader; no live
  mailbox, database write, migration deployment, dependency change, research change or commit
  occurred. SDR-011 is `READY_FOR_HUMAN_REVIEW`; the migration and live acceptance remain for the
  owner. Evidence:
  [SDR-011 §13](SDR-011-mailbox-synchronization.md#13-sdr-0112-implementation-and-canonical-proof-2026-11-28).

- On 2026-11-28 the owner authorized SDR-011.3, live migration deployment and mailbox import. The
  target database was confirmed as PostgreSQL 17.11 / `sdr_assistant` with 15/15 migrations and
  exactly one pending. A protected custom-format backup was created at
  `C:\Users\msmig\Projektai\_backupsForProjects\sdr-assistant-db-20261128-194931`
  (2,626,517 bytes; SHA-256 `bdd21db45df9a83e3384f10e7ecd9cb7f69f589278a669dde56f6821ef9a821a`;
  matching container/host hash; 14 `TABLE DATA` entries; complete archive read; restricted ACL).
  `prisma migrate deploy` applied only `20261128193000_add_mailbox_sync`; the ledger is 16/16 with
  0 unfinished, and the three tables and six enums exist. All 13 existing data tables retained
  identical counts and content hashes. The actual SDR-011.2 `MailboxSyncService` and Prisma adapter
  then imported the enabled PremiumTimberHub mailbox: **108 unique messages** (Inbox 21, Sent 87),
  108 encrypted bodies, 0 unavailable/skipped/truncated, 78 unique threads, 5 messages with 14
  attachment metadata entries, 0 duplicates suppressed and 0 synthetic identities, in 12,379 ms
  with `COMPLETE` status. All 108 stored bodies decrypted and length-verified without displaying
  content. A second run imported 0 messages in 584 ms, kept 108 unique records and left both
  UIDVALIDITY/last-UID/UIDNEXT cursors unchanged. Read/unread flags were identical before and
  after (Inbox 21 seen, Sent 87 seen, 0 flagged, 0 changed). No mailbox modification, attachment
  content download, email send, IMAP APPEND, semantic/LLM call, association, scheduler, frontend,
  research, dependency, commit or push occurred. The temporary harness and baseline were removed;
  no private addresses, subjects or bodies were reported. SDR-011 remains
  `READY_FOR_HUMAN_REVIEW`; human acceptance is pending. Evidence:
  [SDR-011 §14](SDR-011-mailbox-synchronization.md#14-live-deployment-and-import-acceptance-sdr-0113-2026-11-28).

- On 2026-11-28 the owner authorized SDR-011.4, automatic mailbox synchronization and account
  status. Implemented: the global `communication.mailboxSync.frequencyPerDay` setting (1 or 2,
  default 2) with a new `/settings/mailbox` page; an in-process 60 s scheduler with startup
  catch-up, frequency-based due calculation, six-hour credential/TLS/configuration backoff,
  fifteen-minute transient backoff, stale-`RUNNING` recovery, a sweep-overlap guard and the
  existing per-account leases; `POST /email-accounts/:id/check-mail` returning 202 without waiting
  for import; `GET /email-accounts/:id/mailbox-sync` returning counters, cursors, schedule,
  progress and safe failure codes only; and the per-account status card with **Check mail now**,
  active/idle polling, disabled/running guards and safe failure text. No schema/migration change,
  new dependency, mailbox modification, sending, semantic/LLM, association, research change or
  commit occurred. The single canonical proof passed with exit code 0: API build, **85/85**
  backend tests across ten files, `verify:web` **255/255** tests with typecheck/lint/format, and
  **61/61** Playwright scenarios. The proof used mocked IMAP, synthetic accounts, controlled time
  and the mock API; no live synchronization occurred. The live account remained `IDLE`, last
  success `2026-11-28T17:50:15.790Z`, `lastRunImported = 0`, no lease, and no frequency setting row
  was written; the running dev API now has the scheduler, whose next default twice-daily due point
  is approximately `2026-11-29T05:50Z`. SDR-011 remains `READY_FOR_HUMAN_REVIEW`; human acceptance
  is pending. Evidence:
  [SDR-011 §15](SDR-011-mailbox-synchronization.md#15-automatic-scheduling-manual-action-and-account-ui-sdr-0114-2026-11-28).

- On 2026-11-28 the owner authorized SDR-011.6, permanent communication history. Implemented a
  research-independent `communication_thread_counterparties` projection (normalized address,
  domain, thread, direction counts; no research id), transactional/idempotent full/account/thread
  rebuilds, successful-sync maintenance for changed threads, and an internal
  `CommunicationHistoryService` contract for previous outbound, associated inbound replies,
  matching evidence, relevant threads, ambiguity, no-evidence companies and coverage/limitations.
  Matching is exact primary/alternative, non-public domain, then direct-sender-first with
  single-company thread fallback; public-provider domain-only matching is prohibited. Raw inbound
  replies are not labelled commercial responses. The additive index migration was prepared but
  **not applied at the SDR-011.6 stage**; SDR-011.7 later applied it in §17. The canonical proof
  passed with exit code 0: API build and **94/94** tests in thirteen files, including idempotency,
  incremental sync integration, cross-research reuse, ambiguity and the synthetic 21/5/50
  aggregate. A read-only in-memory dry run over the actual 108 messages reproduced 21
  identified-outbound companies, 50 no-evidence companies and 5 companies with unambiguous
  associated inbound replies; direct-sender preference additionally retained one raw association
  in the shared multi-company thread (6 raw / 5 unambiguous), without hiding the ambiguity.
  SDR-011.6 initiated no live mailbox import and made no database write or commit; the prior
  zero-import synchronization at `18:26:22Z` wrote only its mailbox state. SDR-011.6 remains
  `READY_FOR_HUMAN_REVIEW`; its authorized live acceptance is recorded in SDR-011.7. Evidence:
  [SDR-011 §16](SDR-011-mailbox-synchronization.md#16-permanent-communication-history-and-previous-contact-contract-sdr-0116-2026-11-28).

- On 2026-11-28 the owner authorized SDR-011.7 live activation. Target database identity was
  confirmed as PostgreSQL 17.11 / `sdr_assistant` / `sdr` in `sdr-assistant-db` at
  `127.0.0.1:5433`. A protected pre-migration backup was created outside the repository, verified
  by matching container/host SHA-256, 17 `TABLE DATA` entries and a complete `pg_restore` read with
  exit 0. `prisma migrate deploy` applied only `20261128213000_add_communication_history_index`;
  the ledger is **17/17 applied / 0 unfinished**. The index was rebuilt twice through the actual
  `rebuildAll()` implementation: **91 logical rows**, 91 unique keys, identical logical digest,
  136 ms then 54 ms. The live contract returned exactly **71 companies / 21 previously contacted /
  6 raw associated inbound / 5 unambiguous associated inbound / 50 no evidence / 1 ambiguous
  thread** (2 ambiguous messages, 2 companies; 108 messages, 78 threads, 87 outbound, 21 inbound;
  12 associated and 9 unresolved inbound; commercial responses unclassified). **71 index rows
  across 51 domains and 62 threads** are outside the current research, confirming unrelated
  correspondence is retained. Sixteen existing tables retained identical counts and content hashes
  after migration, both rebuilds and restart; authoritative messages (108/87/21), research results
  (154), recipient queues (71) and account settings (2) are unchanged. The API and web dev services
  were restarted; `/health` returned `ok` (API PID 76684), web returned 200, and the startup
  scheduler tick initiated no mailbox import (account `IDLE`, no lease, prior zero-import sync
  `18:26:22.799Z`, messages still 108). SDR-011.7 made no source or migration-file change, no
  semantic/LLM/send call and no commit. Recommendation for SDR-012: rebuild `rebuildAll()`
  synchronously before the eligibility batch and fail closed, then use authoritative
  `communication_messages` for the final per-company send gate; the index remains a prefilter, not
  the irreversible-decision source. SDR-011.7 remains `READY_FOR_HUMAN_REVIEW`; human acceptance is
  required. Evidence:
  [SDR-011 §17](SDR-011-mailbox-synchronization.md#17-live-communication-history-activation-sdr-0117-2026-11-28).
- SDR-012 and its implementation milestone SDR-012.1 were registered on 2026-11-29 after the
  human owner accepted the first-contact engineering consultation and supplied binding product
  decisions. The accepted architecture is PostgreSQL-backed execution state, persisted
  `scheduledAt`/`nextSendAt`, a lightweight in-process scheduler, durable ownership and
  recipient fencing, persistent delivery attempts, global suppression, local `SMTP_SEND`
  persistence and no new infrastructure. The accepted policy keeps `SAME_SUBJECT`/`SIMILAR_SUBJECT`
  skipped, `DIFFERENT_SUBJECT`/`NO_EVIDENCE` only potentially eligible behind an independent
  fail-closed sending-policy gate, and treats a prior response about a different offer as not
  automatically disqualifying. SDR-012.1 is now **`DONE / HUMAN_APPROVED`**: the backend core,
  focused synthetic suite and canonical proof are complete, the additive migration is authored but
  **not deployed**, `FirstContactModule` is **not wired** into `AppModule`, the scheduler is
  disabled by default, there is no controller or frontend change, and no live mailbox
  synchronization, LLM request, email send, database modification, commit or push occurred.
  The API must not be restarted against an unmigrated database because the queue and composition
  paths now read the new execution table. Later milestones SDR-012.2–012.4 are recorded in the
  parent document but are **not registered or authorized**. Evidence:
  [SDR-012](SDR-012-first-contact-execution.md),
  [SDR-012.1](SDR-012.1-first-contact-execution-core.md).

- 2026-11-29 — **SDR-012.2 `DONE / HUMAN_APPROVED`**: the first-contact API
  (status/readiness, start-now and scheduled start, pause/resume/cancel, global suppression
  management), the Communication-tab panel, execution presentation, the composition lock and
  the Settings suppression list are implemented. `FirstContactModule` is registered in
  `AppModule`, but the scheduler stays disabled by default and the fail-closed policy denies
  every launch and send, so no real execution or email can start. The migration remains
  **not deployed** and the live API was not restarted; deployment, policy approval and live
  acceptance are separate authorized milestones. Canonical proof passed: API build and 131
  tests, `verify:web` 267 tests, Playwright 73 tests. Evidence:
  [SDR-012.2](SDR-012.2-first-contact-api-and-communication-ui.md).

- 2026-11-29 — **SDR-012.3 `DONE / HUMAN_APPROVED`**: a protected custom-format backup
  (2,771,771 bytes, SHA-256 `59d84cf8…`) was created and fully read back; exactly the pending
  `20261129070000_add_first_contact_execution` migration was applied (`migrate deploy` exit
  0; ledger 19/19, 0 unfinished), the four tables and six recipient columns were verified,
  and all preservation hashes match. The API and web were restarted after a one-line
  `OutreachMessageBuilder` DI import fix; both are healthy. Read-only live UI acceptance on
  research `cmww8smxb0000z4swhooukamv` confirmed 71 `PREPARED` recipients, the preserved
  PremiumTimberHub account, initial email, signature and PDF attachment, complete coverage,
  the empty global suppression page and the deny-by-default policy blocker with a disabled
  Start control. The first-contact scheduler remains disabled; no execution, delivery
  attempt or suppression row exists. The existing mailbox scheduler performed its normal
  startup IMAP catch-up (automatic, not manually invoked) and returned to `IDLE`. The
  acceptance proof printed 23 `PASS` checks plus `UI_ACCEPTANCE=PASS` and exited 0. The
  migration is now deployed; commercial sending remains unauthorized. Evidence:
  [SDR-012.3](SDR-012.3-database-deployment-and-live-ui-acceptance.md).

- 2026-11-29 — **SDR-012.3 bounded UI corrections `DONE / HUMAN_APPROVED`**: the recipient
  list now renders persisted domain/email suppression state, shows `Suppressed`, and offers
  `Unsuppress` only for a manual `DOMAIN` entry; independent email/opt-out entries remain and
  the existing real `consolva.lt` entry is untouched. The first-contact form radios and
  acknowledgement checkbox are intrinsic-width beside their labels, the interval/scheduled
  inputs are compact, recipient rows are tighter, and zero-alternative rows no longer render
  an expandable section. The suppression count now refreshes while idle; global Settings
  changes are re-read on tab mount. Canonical proof passed: `verify:web` 274 tests plus 12
  focused Playwright scenarios (`12 passed`), exit 0. No send, execution, policy activation,
  LLM request, migration, mailbox synchronization, commit or push. Evidence:
  [SDR-012.3 §10](SDR-012.3-database-deployment-and-live-ui-acceptance.md).

- 2026-11-29 — **SDR-012.4 `DONE / HUMAN_APPROVED`**: a versioned `lt-b2b-v1`
  Lithuania-only gate now allows only accepted Lithuanian legal-entity role mailboxes with a
  supported commercial legal form and company-owned email, after the existing suppression
  and previous-contact gates. It appends controller identification, privacy information, the
  GDPR 6(1)(f) statement and the Lithuanian reply-based opt-out instruction to plain-text and
  HTML messages, and persists opt-out evidence including a fail-closed sender-mapping
  fallback. Live sending remains disabled: `FIRST_CONTACT_LITHUANIA_B2B_POLICY` is absent, so
  the existing unconfigured gate still reports `POLICY_NOT_CONFIGURED`; no execution or
  delivery row exists. Owner-supplied approval/controller/privacy/LIA details are required
  before a separate activation task. Current evidence supports 9 of the 71 queued
  recipients; the other 62 are skipped rather than guessed. Canonical proof: API build +
  10 files/82 tests, exit 0. Evidence:
  [SDR-012.4](SDR-012.4-lithuania-b2b-sending-policy.md).

- 2026-11-29 — **SDR-012.6 `DONE / HUMAN_APPROVED`**: the policy evidence path now consumes
  the persisted Stage 04 company profile (legal name, code, VAT, address, city, country,
  sourced emails) with explicit Stage 04/Stage 05/recipient association validation; email
  normalization decodes percent-encoded addresses and classifies role mailboxes; a new
  inactive `lt-b2b-v2` gate distinguishes explicit, corroborated missing-country,
  insufficient and foreign/contradictory evidence, and accepts IĮ as a legal person. A
  read-only comparison of the current 71 recipients shows 9 old-policy eligible → 17 v2
  eligible (13 explicit, 4 corroborated), with 8 newly eligible; prior-contact evidence
  reduces the practical ceiling to about 10. Existing queue rows were not rewritten. Per-send
  cursor-based synchronization of the execution's account now checks objection freshness
  before each exchange and fails closed if it cannot complete. Canonical proof: API build +
  13 files/125 tests, exit 0. No activation, sending, LLM, external enrichment, migration or
  mailbox synchronization. Evidence:
  [SDR-012.6](SDR-012.6-recipient-evidence-and-normalization-corrections.md).

- 2026-11-30 — **SDR-012.7 `DONE / HUMAN_APPROVED`**: read-only end-to-end dry run against
  the 71 persisted Thermo Abachi recipients using the real PostgreSQL first-contact store,
  communication-history adapter/index, semantic cache, production eligibility functions and
  the inactive `lt-b2b-v2` gate with a temporary isolated approval document. Result:
  **17 policy-eligible**, **10 final potentially eligible**, **21 with prior communication
  evidence overall / 7 among policy-eligible**, **1 suppressed (Consolva, still suppressed)**,
  and **6 semantic-pending** recipients requiring a live LLM call; no LLM call was made.
  History coverage complete (1 account, Sent complete); no execution or delivery attempt was
  created; DB execution/send counts unchanged. The Communication queue API/UI now exposes and
  distinguishes the prepared address from the policy-selected effective delivery address, and
  the send path records the effective address in attempts and outbound history. Canonical
  proof: API build + dry run + targeted API tests + `verify:web`, exit 0. No activation,
  SMTP, scheduler, external enrichment or research change. Evidence:
  [SDR-012.7](SDR-012.7-first-contact-dry-run-acceptance.md).

- 2026-11-30 — **SDR-012.8 `DONE / HUMAN_APPROVED`**: the controlled demonstration was
  executed and all three emails were received by the owner. Live acceptance found the
  execution completed only on the next scheduled tick after the final send; the lifecycle now
  completes immediately after the final recipient, clears `nextSendAt`, and relies on the
  existing terminal UI/polling behavior. Duplicate limitation strings are deduplicated before
  rendering. Read-only PostgreSQL acceptance confirms 3 `SENT` recipients, 3 successful
  attempts, 3 `SMTP_SEND` history rows, unique Message-IDs, 210 s attempt gaps with the
  configured 3-minute interval, no duplicates, no commercial attempts, and preserved records;
  Lithuanian and Latvian commercial research remain `POLICY_NOT_CONFIGURED`. Canonical proof:
  API build + 20 send tests + `verify:web` (276 tests) + DB/API acceptance, exit 0. No email,
  reseed, reset, policy activation or commercial change. Evidence:
  [SDR-012.8](SDR-012.8-controlled-first-contact-demonstration.md).

- 2026-11-30 — **SDR-012 technical acceptance / closure**: the owner accepted the first-contact
  execution implementation and the controlled live demonstration. All three approved test
  messages were received; PostgreSQL shows three `SENT` recipients, three successful attempts,
  three matching `SMTP_SEND` history rows, unique Message-IDs, no duplicate sends and no
  commercial attempts. The demonstration execution is `COMPLETED` with `completedAt` and no
  `nextSendAt`; SDR-012.1–.8 are `DONE / HUMAN_APPROVED`. This is **technical acceptance only**:
  it does not authorize commercial sending. Lithuanian and Latvian commercial sending remain
  disabled. SDR-012A is registered as a separate `TODO` task for approved Lithuania v2 and
  Latvia policy, controller/privacy/LIA documentation, final eligibility verification and
  controlled commercial activation. Evidence:
  [SDR-012.8](SDR-012.8-controlled-first-contact-demonstration.md),
  [SDR-012A](SDR-012A-commercial-sending-policy-activation.md).

- 2026-11-30 — **SDR-012A `READY_FOR_HUMAN_REVIEW`**: one shared `baltic-b2b-v1` policy now
  serves Lithuania and Latvia, reusing the accepted v2 Stage 04 profile, ownership,
  normalization and role-mailbox evidence. Lithuania keeps its v2 rules and footer. Latvia
  adds SIA/AS/VAS/VSIA/PS/KS legal-entity evidence, explicit/corroborated country tiers
  (11-digit code, `LV` VAT, `.lv`) and a localized Latvian opt-out footer; `IK` and foreign
  forms are rejected. The controller/privacy block is shared, while each jurisdiction needs
  its own approval and LIA record; absent/malformed configuration stays fail-closed and no
  approval was fabricated. The demonstration gate now delegates non-demo research and
  research-scoped versions/footers correctly. Read-only two-research dry run: Lithuania
  **17 policy-eligible / 10 final potentially eligible**, 1 suppressed (`consolva.lt`),
  6 semantic-pending, 2 effective-address corrections; Latvia **0 prepared recipients**
  (41 Stage 04 profiles, no Stage 05 queue) and `QUEUE_NOT_PREPARED`. No execution, delivery
  attempt, suppression or research row was written. Canonical proof: API build + 12
  files/120 tests + dry run, exit 0. Commercial activation is not authorized and remains
  blocked on owner policy/legal documentation, the Latvian queue, six semantic decisions and
  scheduler/config application. A pre-existing stale scheduler assertion is documented and
  is corrected in the final-preparation entry below. Evidence:
  [SDR-012A](SDR-012A-commercial-sending-policy-activation.md).

- 2026-11-30 — **SDR-012A final activation preparation**: the Latvian gap is a failed
  `contact-discovery-v1` run (`cmx38kogd0004jsswaymmo333`, `FAILED`, 12/41 processed, 11
  accepted/1 excluded, `publishedAt: null`, missing source index 5 `lv.sauna.lt`), not a
  missing auto-launch or configuration. The error class is `PrismaClientKnownRequestError`;
  only that class was persisted, so the exact Prisma code remains unconfirmed. The most
  consistent hypothesis is the per-result Prisma transaction/run-row lock pattern under 8-way
  concurrency; a data-specific persistence issue and pool timeout remain alternatives.
  Auto-launch, the `stage05:contact-discovery-v1` start key and Stage 04 input were correct.
  The generic resume endpoint is wired to the legacy lead-qualification engine and must not be
  used for this run; the correct existing `ContactDiscoveryRuntime` can be invoked by a
  one-off operator command after paid-discovery approval. The scheduler is now explicitly
  opt-in via `FIRST_CONTACT_SCHEDULER_ENABLED` (no demo coupling, default false); the stale
  scheduler assertion was corrected to immediate `COMPLETED` and is included in proof; a
  ready-to-fill `FIRST_CONTACT_B2B_POLICY` template with one shared controller/privacy block
  and separate LT/LV approvals/LIAs was added at
  `apps/api/first-contact-b2b-policy.example.json`; the six Lithuanian semantic cases require
  only the existing preflight/live-LLM path, with no extra implementation. Canonical proof:
  API build + **14 files/145 tests** + read-only Stage 05/queue checks + two-research dry run,
  exit 0. No sending, scheduling, live LLM request, paid discovery, policy approval or legal
  record was created. Evidence:
  [SDR-012A §16](SDR-012A-commercial-sending-policy-activation.md#16-final-activation-preparation-2026-11-30).

- 2026-11-30 — **SDR-012A final operational correction**: the failed Latvian Stage 05 run was
  resumed with `ContactDiscoveryRuntime` and completed **41/41** (38 accepted, 3 excluded,
  0 technical failures), published at `2026-11-30T14:32:30.957Z`; the 12 prior results were
  preserved and index 5 was filled. The queue is prepared from that run with **38 recipients**
  and 61 alternative contacts. The shared policy is now **`baltic-b2b-v2`** and uses combined
  evidence: legal form, registration/VAT/Stage-05 registration identifier, or a combined
  business identity (name + street address + commercial activity + target country); country can
  be established by explicit country, target registration, Stage 05 target address/telephone/
  local-presence evidence, two supporting geographic signals, or legal form + target domain.
  Missing individual fields no longer disqualify; foreign/non-legal entities, public/unowned
  mailboxes, individual contacts, suppression, opt-out, duplicate and authoritative-history
  checks remain. Read-only counts: **Lithuania 39 policy-eligible / 23 final** (was 17/10),
  **Latvia 22 / 12** (was 0/0), with concrete exclusion-domain lists in the task record.
  Autonomous semantic resolution is preserved (14 LT / 10 LV pending; no separate approval).
  A controller-filled draft `apps/api/first-contact-b2b-policy.draft.json` uses the verified
  UAB „Alfasis“ data; approvals and LIA remain explicitly pending, and the published privacy
  notice is documented as insufficient for B2B outreach until updated. Canonical proof: API
  build + **15 files/152 tests** + Stage 05 41/41 publication/38-recipient queue checks + draft
  checks + two-market dry run, exit 0. No sending, scheduling, live LLM, fabricated approval or
  commit. Evidence:
  [SDR-012A §17](SDR-012A-commercial-sending-policy-activation.md#17-final-operational-correction-2026-11-30).

- 2026-11-30 — **SDR-012A redundant qualification removal**: Stage 05 is now the authoritative
  recipient source. The active gate is **`baltic-b2b-v3`** and only checks owner policy
  configuration, jurisdiction enablement, coverage acknowledgement, prepared-address
  normalization/validity and the localized footer; legal form, registration/VAT, explicit
  country, ownership, public-provider status and mailbox category no longer block. The obsolete
  `lt-b2b-v2` wrapper/test was removed. All **71 Lithuanian + 38 Latvian** prepared recipients
  enter automatic evaluation (`prepared 71/38, policy-blocked 0`); dry-run final is **49 LT**
  (1 suppression, 1 cached same-subject, 20 semantic-pending) and **22 LV** (16
  semantic-pending). Public/named addresses are allowed and percent-encoded ones normalized
  (`presteja.lt`, `vinitaplius.lt`); only malformed addresses are `ADDRESS_INVALID`. The
  controller-filled draft still has pending approvals/LIA and the privacy-notice/legal gaps are
  unchanged. Canonical proof: API build + **14 files/128 tests** + Stage 05 publication/38-seat
  queue + two-market dry run, exit 0. No sending, scheduling, live LLM, fabricated approval or
  commit. Evidence:
  [SDR-012A §18](SDR-012A-commercial-sending-policy-activation.md#18-redundant-recipient-qualification-removed-2026-11-30).

- 2026-11-30 — **SDR-012A universal commercial sending restored**: removed the mandatory
  `FIRST_CONTACT_B2B_POLICY` prerequisite, jurisdiction approval/LIA runtime dependencies, the
  old policy template/draft, `baltic-b2b.policy.ts` and the `lt-b2b-v2` wrapper/test. The active
  **`universal-b2b-v1`** gate is always configured, uses the verified UAB „Alfasis“ controller
  and localized LT/LV/generic footers, does not filter by jurisdiction/legal form/registration/
  VAT/country/ownership/category, trusts the Stage 05 queue, and only rejects malformed
  prepared addresses. `FIRST_CONTACT_SCHEDULER_ENABLED=true` was set in the local `.env` and the
  API was rebuilt/restarted. Live readiness: LT 71 recipients / 0 blockers / no execution; LV
  38 / 0 blockers / no execution; both `policyConfigured: true`. Focused in-memory tests verify
  Start now and Scheduled start through the real gate and scheduler with no real email or
  commercial execution. Canonical proof: API build + **15 files/129 tests** + live readiness +
  published Stage 05/38-seat queue + dry run (LT 71/49, LV 38/22, 0 policy-blocked), exit 0. No
  real email, scheduling or commit. Evidence:
  [SDR-012A §19](SDR-012A-commercial-sending-policy-activation.md#19-universal-commercial-sending-restored-2026-11-30).

- 2026-11-30 — **SDR-012A schedule input format**: replaced the browser-locale
  `datetime-local` control with an explicit `YYYY-MM-DD HH:mm` text field (placeholder
  `2026-12-01 07:00`), accepting both space and `T` separators while preserving
  Europe/Vilnius-to-UTC parsing. `npm run verify:web` passed: typecheck, lint, 32 files/276
  tests and formatting, exit 0. No API, scheduler, sending or execution change. Evidence:
  [SDR-012A §20](SDR-012A-commercial-sending-policy-activation.md#20-schedule-input-datetime-format-2026-11-30).

- 2026-12-01 — **SDR-012A outgoing messages saved to Sent**: first-contact SMTP now sends one
  precompiled raw MIME message and, after acceptance, appends the same bytes to the assigned
  mailbox's actual `\Sent` folder (`INBOX.Sent`). The append first searches by Message-ID,
  skips an existing copy, and never changes a successful SENT outcome when discovery, search or
  APPEND fails. Local communication history is unique on
  `(account, mid:<Message-ID>)`; IMAP import uses `skipDuplicates`. Historical restoration
  assessment: 48 LT + 21 LV campaign sends have Message-ID/text metadata, but original raw
  MIME/HTML and all attachment bytes are unavailable, so no faithful backfill was attempted.
  Verification: API build + **21 files/189 tests** + live health + completed campaigns (48/21
  SENT) + no active campaigns + `INBOX.Sent` initial sync, exit 0. API restarted; no email,
  test email, or historical backfill. Evidence:
  [SDR-012A §21](SDR-012A-commercial-sending-policy-activation.md#21-save-outgoing-messages-to-the-sent-folder-2026-12-01).

- 2026-12-02 — **SDR-012A `DONE / HUMAN_APPROVED`**: the owner accepted the universal
  commercial sending implementation and the Sent-folder APPEND as the final scope. The accepted
  application changes are committed and pushed; no Stage 01–05, research, eligibility or
  sending behavior changed during deployment preparation. The Ubuntu deployment handover is at
  [docs/deployment/handover-2026-12-02.md](../deployment/handover-2026-12-02.md). Production
  sending remains disabled for initial deployment verification
  (`FIRST_CONTACT_SCHEDULER_ENABLED=false`). Evidence:
  [SDR-012A §22](SDR-012A-commercial-sending-policy-activation.md#22-human-acceptance-and-final-closure-2026-12-02).

- 2026-12-09 — **SDR-015 `DONE / HUMAN_APPROVED`**: Research V2 runs now create a
  `researches` row with product, country and the submitted Commercial category; persist the
  OpenAI response ID, real completed-search count, heartbeat, terminal status/error, the
  complete provider response and a deterministic `schemaVersion: 2` result (candidates,
  proposed classifications, evidence URLs, model text, usage/tool usage and duration);
  expose `GET /research` and `GET /research/:id` with a public projection that excludes
  `rawResponse`; and render factual search/elapsed progress plus saved candidates in the
  existing workspace. The parser was verified against the actual 2026-12-05/08/09 temp
  responses, SOL and the original cancelled Experiment A; the 2026-12-05 second response
  now yields **81** candidates (6 exact / 62 category / 13 unknown) after the `Candidate`
  header correction. Proof: API build PASS, **601** API tests passed (7 skipped),
  `verify:web` **283** tests plus typecheck/lint/format PASS, and Playwright **80/80**
  passed in 3.3 minutes; the whole canonical command exited 0. The SDR-012.3 contract was
  checked: zero-alternative rows omit the disclosure, so the authorized narrow E2E
  assertion correction now verifies that the empty block and its text are absent.
  The additive migration was then applied to the local DEV database after a preflight and
  a verified protected backup (7,227,089 bytes, SHA-256 `048b2ca4…91af3`): **21/21**
  migrations applied, all existing counts and the research content fingerprint unchanged,
  new columns defaulted without row rewrites. No explicit API restart and no paid provider
  call were made by the agent. The human owner then completed the live UI run on Thermo
  Abachi Cladding / Latvia: `COMPLETED`, 9:52, 39 searches, **65** candidates (5 exact /
  54 category / 6 unknown), with working progress, history and results presentation. The
  final persisted record (`cmxg6qs4p0000sgsw57fqdnw1`) was checked read-only against
  `rawResponse`: summary text, all 65 companies, classifications, 140 evidence URLs, parse
  counters and every usage/tool/timing statistic matched; no mismatches. SDR-015 is
  `DONE / HUMAN_APPROVED`; the closure commit and push are recorded in the completion
  report. Evidence:
  [SDR-015 §7.4–§7.6](SDR-015-research-persistence-progress-and-results.md#74-alternative-contacts-contract-review-and-final-proof-run).

- 2026-12-10 — **SDR-016 `READY_FOR_HUMAN_REVIEW`**: Lead Qualification V2 is implemented
  under a narrow Research Freeze exception. Research V2 results are mapped to the existing
  qualification model, `EXACT_PRODUCT` / `PRODUCT_CATEGORY` are accepted without systematic
  re-evaluation, `UNKNOWN` candidates receive a bounded verification (evidence pages plus one
  `deepseek-flash` call with a new Lead Qualification prompt), and Contact Discovery V1 collects
  contacts. Manual and automatic launches share the canonical key
  `stage05:contact-discovery-v2:<researchId>`; a conflicting key returns `409`, a completed run
  is not replaced, and a 60-second sweep recovers a pending marker without a restart. The
  completion marker is written atomically with the Research result and only V2 results are
  auto-started. Own-company exclusion uses the assigned sender domain only; no name or domain
  is hardcoded. The canonical proof passed with exit code 0: API build, **638 API tests**
  (7 skipped), `verify:web` **284** tests with typecheck/lint/format, and Playwright
  **80/80** in 3.2 minutes. The real Latvia pilot (65 candidates) was not executed and remains
  a separately authorized operation. Evidence:
  [SDR-016 §8](SDR-016-lead-qualification-v2.md#8-verification-result).

- 2026-12-10 — **SDR-016 `DONE / HUMAN_APPROVED`**: the owner accepted the technical
  verification and the experimental Latvia pilot and authorized closure. The pilot run
  `cmxhdva510000goswyzhi3211` for research `cmxg6qs4p0000sgsw57fqdnw1` is preserved as the
  immutable comparison baseline: 65 / 59 / 6 / 0, matrix 4-1 / 52-2 / 3-3, 3 ×
  `EMAIL_NOT_FOUND` + 3 × `INSUFFICIENT_EVIDENCE`, and the recorded LLM/fetch/Exa usage.
  Closure confirms the technical integration and pilot evidence only; it does **not** confirm
  the pilot contacts as suitable for communication. Publication/supersession flags may change
  under the existing mechanism; result rows, decisions, metadata and usage are read-only.
  Evidence: [SDR-016 §10](SDR-016-lead-qualification-v2.md#10-pilot-baseline-and-closure-2026-12-10).

- 2026-12-10 — **SDR-017 `READY_FOR_HUMAN_REVIEW`**: Contact Discovery V2 separates
  commercial qualification from communication readiness, derives three axes without a
  migration, establishes official-site identity independently of the Research URL, attributes
  contacts by verifiable evidence (catalogue operator, other company, free-mail MEDIUM,
  group domain, unsuitable mailbox), adds bounded `deepseek-flash` adjudication, and blocks
  legacy/stale/unvalidated queues at preparation, start, resume and scheduler processing.
  The new version is `contact-discovery-v2.1` with key
  `stage05:contact-discovery-v2.1:<researchId>`; SDR-016 runs remain readable and untouched.
  Canonical proof exit code 0: API build, **673 API tests** (7 skipped), `verify:web`
  **284** tests with typecheck/lint/format, Playwright **80/80** in 3.3 minutes. The real
  Latvia re-pilot and the audited 100 % attribution check remain separately authorized.
  Evidence: [SDR-017 §9](SDR-017-contact-discovery-v2.md#9-verification-result).

- 2026-12-10 — **SDR-017 real Latvia re-pilot executed** (run
  `cmxhj9nlo0000t8swkrtb71by`, 54.039 s, 65 / 61 / 4 / 0). The SDR-016 baseline results and
  usage are unchanged; its publication flags were superseded under the existing mechanism.
  The old 59-recipient queue is blocked (`QUEUE_SOURCE_UNVALIDATED` before, `QUEUE_STALE`
  after) and was not replaced; no e-mail or first-contact execution occurred. The pilot found
  a queue-eligible Harvia dealer free-mail false positive, an adjudication ownership
  staleness affecting 13 companies / 15 contacts (11 of them with no actual primary),
  over-strict site identity causing false losses, and a VMS UNKNOWN verification empty
  answer. SDR-017 was later superseded by Contact Discovery V3 (2026-12-11); autonomous
  communication is not recommended for its historical results. Evidence:
  [SDR-017 §12](SDR-017-contact-discovery-v2.md#12-real-latvia-re-pilot-2026-12-10-authorized-execution-note).

- 2026-12-11 — **SDR-017 `SUPERSEDED`; SDR-018 `READY_FOR_HUMAN_REVIEW`**: the
  Contact Discovery V2.1 realization is archived as a replaced, not accepted,
  solution. The new Contact Discovery V3 module is built on the simple
  15-company experiment methodology: Firecrawl site/contact pages, an optional
  Exa supplement, one bounded DeepSeek Flash call (plus at most one follow-up
  when there are no contacts or ownership is uncertain), and programmatic
  grounding of every email, source URL and quote. The LLM makes the semantic
  attribution; catalogue contacts are not rejected merely for being catalogue
  contacts, and unconfirmed addresses are stored but never send-eligible.
  `EXACT_PRODUCT` / `PRODUCT_CATEGORY` are trusted except for clear,
  evidence-based mismatches; provider failures remain technical failures.
  Telephone numbers, addresses, registration and VAT codes are deliberately not
  collected. The existing `lead_qualification_runs` / `lead_qualification_results`
  tables and the Contacts UI are reused because `research_recipients.sourceRunId`
  and `sourceResultId` are provenance strings with no foreign keys; no migration
  is required and all historical rows/queues remain intact. Communication accepts
  only `contact-discovery-v3` contract-3 confirmed and grounded contacts, so
  SDR-016/SDR-017 pilot results cannot be used for new sends. Research V2 was
  touched only at the post-completion launch hook. No real pilot, live DB
  migration, production publication, queue preparation or email sending was
  performed. Canonical proof **PASS, exit code 0**: API build, **54 files / 512
  API tests**, `verify:web` **35 files / 284 tests**, and Playwright **81/81**
  in 5.1 minutes. The authorized test-configuration correction moved Playwright
  to dedicated SDR ports 3200/4200, disabled existing-server reuse, and added a
  port guard that rejects a port owned by another application; the BigSale
  container was not stopped. The existing Contacts UI is covered by a V3
  rendering scenario, and a focused test confirms historical SDR-016/SDR-017
  runs stay readable but never send-eligible. Evidence:
  [SDR-018 §8](SDR-018-contact-discovery-v3.md#8-verification-result).

- 2026-12-11 — **SDR-018 acceptance pilot executed (awaiting owner evaluation)**: real V3 run
  `cmxj0aycd0000xosw58aov7gy` over all 65 saved Latvia candidates: **65 processed / 64 accepted /
  1 excluded / 0 technical**, 56 companies with contacts, **92 confirmed emails**, 0 unconfirmed;
  55 queue primaries + 36 alternatives; 241 Firecrawl / 37 Exa / 101 DeepSeek calls; 871,897 prompt +
  15,047 completion tokens; $1.4544 estimated, under the $4.60/€5 budget; 210 s. VINOKO was the only
  commercial exclusion; the three controls (Swedbank, Rimi, Microsoft) were all excluded as mismatches.
  The existing Contacts tab rendered `Contacts 64` with the V3 emails and the single VINOKO exclusion.
  The existing page prepared the V3 queue (55 recipients), replacing 32 old PREPARED rows; there was no
  SENT/SKIPPED history or execution for this research, and no email was sent. Findings: Premium Timber
  Hub / Alfasis (own company) is queue-eligible; AVE Riga is omitted due to the shared timbermarket.eu
  domain; 12 directory contacts, including 2 Exa-library sources, need human audit. SDR-018 remains
  `READY_FOR_HUMAN_REVIEW`; pilot evidence:
  [SDR-018 §10](SDR-018-contact-discovery-v3.md#10-acceptance-pilot--2026-12-11).

- 2026-12-11 — **SDR-018 pilot corrections applied (awaiting owner review)**: the accepted pilot
  findings were fixed inside SDR-018 without a new task or paid rerun. Generic own-company
  protection now uses the assigned sender domain and signature company; Communication
  deduplication keys by result identity and unique queue keys (AVE Riga and Danfort Wood are
  separate); Exa library place pages are not send-eligible (Danfort Wood and AMEKSS become
  unconfirmed); and an UNKNOWN website mismatch is `INSUFFICIENT_EVIDENCE` rather than proven
  commercial irrelevance (VINOKO namesake risk). The original pilot files are preserved; the
  corrected evaluation of stored data is **63 accepted / 2 excluded / 0 technical**, **53
  companies with a confirmed contact**, **88 confirmed / 4 unconfirmed emails**, **53 queue
  recipients / 35 alternatives**. The original pilot run remains contract 3, its derived queue
  was cleared and its source marker reset; future corrected runs use contact-discovery-v3.1 with contract 4. Canonical proof
  **PASS, exit code 0**: API build, **54 files / 518 tests**, `verify:web` **35 files / 284 tests**,
  Playwright **81/81** in 3.1 minutes. Evidence:
  [SDR-018 §11](SDR-018-contact-discovery-v3.md#11-pilot-corrections--2026-12-11).

- 2026-12-11 — **SDR-018 V3.1 reprocessing run executed (awaiting owner review)**: raw Firecrawl/Exa/DeepSeek
  responses were not persisted, so a full provider replay without paid calls is impossible. The stored
  derived result rows were nevertheless reprocessed through the normal V3.1 start/execute/validate/publish
  lifecycle with no paid call: run `cmxj63ill0000osswcr475jmx`, version `contact-discovery-v3.1`, contract 4,
  **65 processed / 63 accepted / 2 excluded / 0 technical**, **53 companies with confirmed contacts**,
  **88 confirmed / 4 unconfirmed emails**, **53 queue recipients / 35 alternatives**. The queue was prepared
  only through the normal endpoint. Contacts UI showed **Contacts 63** with two exclusions; Communication
  showed **53** recipients with AVE Riga present and Premium Timber Hub / Alfasis, Danfort Wood and AMEKSS
  absent; readiness had only `COMMUNICATION_NOT_CONFIGURED` and no execution/send. A live account-signature
  change added `QUEUE_RECIPIENT_OWN_COMPANY` and was restored, proving dynamic own-company protection after
  Contact Discovery. Canonical proof **PASS, exit code 0**: API **54 files / 520 tests**, web **35 files /
  284 tests**, Playwright **81/81** in 3.6 minutes. Evidence:
  [SDR-018 §12](SDR-018-contact-discovery-v3.md#12-v31-reprocessing-run--2026-12-11).

- 2026-12-11 — **SDR-018 accepted `DONE / HUMAN_APPROVED`.** Research V2 and Contact Discovery
  V3.1 are approved realizations; future work returns only for concrete defects found in practical
  use. Known limitations are preserved in [SDR-018 §13](SDR-018-contact-discovery-v3.md#13-closure--done--human_approved-2026-12-11):
  the V3.1 run was reprocessed from derived V3 result rows, not full provider responses; Mato Sauna's
  Latvia commercial activity and Stora Enso's contact suitability for the specific product still need
  verification before real sending; Contact Discovery acceptance is not permission to start sending;
  VINOKO remains unverified; directory contacts need human review; V3.1 publication is local DEV only.
  The owner authorized documentation cleanup, commit and push. No additional paid call, email send,
  first-contact execution, Research change or production publication was performed.

- 2026-12-12 — **SDR-019 implementation complete, `READY_FOR_HUMAN_REVIEW`**: the existing
  Communication module now applies the approved product-aware repeat-contact rule and processes
  linked replies automatically after every successful mailbox synchronization. Same company +
  same product is blocked from prior `SENT`/`UNCERTAIN` attempts joined to `Research.productId`;
  a known different product remains eligible unless suppression, opt-out, incomplete evidence or
  an unresolved attempt blocks it. A new additive `CommunicationReply` table stores one row per
  message, linked programmatically through thread headers and sender identity only. DeepSeek Flash
  returns a strict category, English summary and email/domain opt-out scope; a deterministic
  multilingual opt-out check takes precedence and uses the existing suppression table. The
  Communication tab shows prepared/sent/pending/failed/replied/interested counts and the reply
  list; no additional scheduler, mail client, automatic reply or follow-up was created. Canonical
  proof **PASS, exit code 0**: API build, **60 files / 554 tests**, `verify:web` **36 files / 287
  tests**, Playwright **82/82** in 2.8 minutes. The migration is authored but not applied; live
  database deployment, real sending and paid LLM processing on real mailbox data remain separately
  authorized. Evidence: [SDR-019 §7](SDR-019-communication-completion.md#7-verification-result).

- 2026-12-14 — **SDR-019 practical validation on local DEV (authorized)**: a verified
  PostgreSQL backup was created before applying migration `20261212214500_add_communication_replies`;
  all 22 migrations are now applied and the pre/post row counts are unchanged. Read-only product-rule
  check on the Latvia queue: **53** recipients → **12 SAME_PRODUCT**, **0
  DIFFERENT_PRODUCT**, **41 UNKNOWN**. The existing mailbox sync linked **9** inbound campaign replies
  from 11 header candidates (2 rejected by sender-identity check; 9 distinct message ids), and all 9
  were assessed: **6 INTERESTED, 2 QUESTION, 1 NEGATIVE, 0
  OPT_OUT**. One reply returned a transient `INVALID_JSON` twice and succeeded on the third sync.
  Repeated syncs kept the row count at 9, left the seven earlier assessed `processedAt` timestamps
  unchanged, and retried only the failed row. Quoted campaign opt-out instructions in all 9 replies
  produced **0** deterministic detections and **0** suppressions; the single existing suppression
  remains `DOMAIN / MANUAL`. API (`127.0.0.1:4000`) and Web (`127.0.0.1:3000`) are running for review;
  no first-contact execution, email send or campaign activation occurred. The real Sent-folder
  end-to-end check with the owner-controlled recipient remains pending. Evidence:
  [SDR-019 §9](SDR-019-communication-completion.md#9-practical-validation--2026-12-14).

- 2026-12-14 — **SDR-019 UI corrections DEF-01/DEF-02 (still `READY_FOR_HUMAN_REVIEW`)**: the
  Researches page now shows a cross-research Communication card (Emails sent, Replied companies,
  Interested companies, Check all mailboxes, truthful last-check information), per-research
  Sent/Replied/Interested or `Communication not started`, and preserves existing filters and rows.
  A read-only `GET /communication/overview` and `POST /communication/check-mailboxes` were added;
  the action uses the existing per-account manual mailbox sync and reply processor. The research
  Communication tab is reordered to Communication overview → Replies → First contact → Recipient
  queue, adds **Check mailbox now** for the assigned account, collapses technical readiness details
  for executed campaigns while keeping active blockers visible, and renames the queue card. Current
  DEV metrics render **72 sent / 9 replied / 6 interested** across 9 researches. Canonical proof
  **PASS, exit code 0**: API **61 files / 558 tests**, `verify:web` **37 files / 289 tests**,
  Playwright **85/85** in 3.5 minutes. No email was sent, no campaign was activated, no commit or
  push was made. Evidence: [SDR-019 §11](SDR-019-communication-completion.md#11-ui-correction-cycle--def-01--def-02-2026-12-14).

- 2026-12-14 — **SDR-019 semantic dry-run and controlled E2E preparation (still
  `READY_FOR_HUMAN_REVIEW`)**: the authorized semantic dry-run on the 53-recipient Latvia research
  produced **12** program-registered same-product contacts (deterministic `SAME_PRODUCT`), **17**
  imported IMAP history contacts (all skipped; 16 `SAME_SUBJECT`, one `INVALID /
  PRIVACY_FAILURE` then `SAME_SUBJECT` on one retry), and **24** recipients with no previous
  contact (history-level `ELIGIBLE / NO_EVIDENCE`). The run made 18 DeepSeek Flash calls, wrote no
  cache/recipient/execution rows, changed no code and sent no email. Known limitations were
  preserved: the deterministic product rule still covers only program sends; the 17 imported
  contacts rely on the semantic fallback; there was no different-product prior-contact case in
  this queue; the transient privacy-invalid response was accepted as fail-closed with no code
  correction. Evidence: [SDR-019 §12](SDR-019-communication-completion.md#12-semantic-dry-run--53-latvia-recipients-2026-12-14).
  The controlled end-to-end test passed. The owner confirmed the controlled recipient and
  authorized a new isolated demonstration setup; research
  `demo-first-contact-sdr019-e2e` has one recipient and its one first-contact execution completed
  with `SENT: 1`. The real Sent folder was verified by read-only IMAP search: exactly one message
  with the matching Message-ID in `INBOX.Sent`. Two replies were imported and automatically linked:
  an `INTERESTED` reply and an `OPT_OUT` reply. The opt-out created an `EMAIL` suppression for
  the test address; no automatic reply was sent and no active execution remained. The real
  53-recipient queue and the old demonstration are unchanged. Evidence:
  [SDR-019 §13](SDR-019-communication-completion.md#13-controlled-end-to-end-test--completed-2026-12-14).

- 2026-12-14 — **SDR-019 DEF-03 recipient check (still `READY_FOR_HUMAN_REVIEW`)**: the
  Communication overview now has **Check recipients**, using the existing first-contact readiness
  and the shared recipient evaluator from the existing preflight without creating an execution,
  sending mail or changing recipient decisions. It shows Prepared, Previously contacted for this
  product, Other excluded, Eligible, Sent, Replied and Interested values, the last check time and
  a separate per-recipient queue result/skip reason. A new read-only snapshot schema/migration
  (`20261214133736_add_recipient_checks`) stores results; the existing semantic cache is reused.
  The real Latvia check produced **53 prepared → 29 previously contacted (12 program + 17 imported
  history) → 0 other excluded → 24 eligible**, with no execution and the queue still 53
  `PREPARED`. A second check reused the 17 cached semantic assessments. After removing only the
  test suppression `EMAIL`, the old result became stale and the rerun
  reproduced 53 / 29 / 0 / 24; the existing manual domain suppression and the two test
  replies/history remain. Canonical proof **PASS, exit code 0**: API **62 files / 561 tests**,
  `verify:web` **37 files / 293 tests**, Playwright **86/86** in 3.6 minutes. No real email was sent
  for DEF-03, no production publication, commit or push was made. Evidence:
  [SDR-019 §14](SDR-019-communication-completion.md#14-def-03--recipient-check-before-sending-2026-12-14).

- 2026-12-14 — **SDR-019 closed `DONE / HUMAN_APPROVED`**: the owner accepted the DEF-03
  practical review and confirmed all planned SDR-019 functionality. The controlled E2E,
  semantic dry-run and recipient-check results and known limitations are preserved in the task
  record. No additional functionality, production publication or real campaign activation was
  authorized. Evidence: [SDR-019 §15](SDR-019-communication-completion.md#15-closure-2026-12-14).

- 2026-12-15 — **SDR-020 closed `DONE / HUMAN_APPROVED`**: the owner accepted the confirmed
  parser root cause, diagnostics correction, historical audit, transactional/idempotent
  Spanish recovery (48 → 63 candidates; 2/44/17) and the verified API/UI result. The
  canonical proof passed with API build, 63 test files / 566 tests passed (5 optional
  historical-artifact tests skipped), unchanged repeated recovery and live DB/API/UI
  verification. Research V2 prompts, parameters and methodology remain unchanged; no new
  paid research, communication, campaign or Stage 05 execution was performed. Permanent
  regression fixture and recovery/verification tooling are preserved; temporary
  investigation artifacts were removed. Evidence:
  [SDR-020 §13](SDR-020-research-v2-candidate-loss.md#13-closure-2026-12-15).

- 2026-12-15 — **SDR-021 closed `DONE / HUMAN_APPROVED`**: the owner accepted the explicit
  Contact Discovery rerun operation, the server-enforced eligibility and concurrency guards,
  the preserved publication/failure behavior, recipient reconciliation integration and the
  Contacts confirmation/progress UI. The canonical proof passed with API **64 files / 577
  tests** (5 skipped), Web `verify:web` **37 files / 293 tests**, and Playwright **87/87**.
  The read-only Spanish diagnostic reconciled all 48 published results: 45 accepted → 27
  PREPARED recipients, with the 18 missing accepted candidates all lacking a confirmed
  usable email; the 3 excluded candidates never enter the queue. The real Spanish rerun was
  not executed, and no paid provider call, communication activation, email send, schema
  migration or production deployment occurred. Evidence:
  [SDR-021 §20](SDR-021-contact-discovery-rerun.md#20-closure-2026-12-15).

- 2026-12-15 — **SDR-022 implementation ready (`READY_FOR_HUMAN_REVIEW`)**: Firecrawl HTTP 429
  handling now uses a shared process-wide cooldown, provider timing, bounded retries, jitter
  and configurable request pacing; Contact Discovery persists sanitised provider diagnostics,
  keeps successful results and exposes incomplete, waiting and Resume states. Technically
  incomplete runs no longer publish, supersede a valid publication or reconcile the recipient
  queue. The final canonical proof passed with API **65 files / 595 tests** (5 skipped), Web
  `verify:web` **37 files / 293 tests**, and Playwright **89/89**. The real Spanish rerun was
  not executed and no paid provider call, communication activation, email send, schema
  migration or production deployment occurred. Evidence:
  [SDR-022 §12](SDR-022-contact-discovery-provider-rate-limit-resilience.md#12-verification-result).

- 2026-12-16 — **SDR-022 acceptance corrections ready (`READY_FOR_HUMAN_REVIEW`)**: first-contact
  activation now requires a technically complete, current Contact Discovery publication, with
  distinct active-run, newer-incomplete and published-technical-failure readiness reasons enforced
  in API readiness, server validation, transactional execution creation and Web activation
  controls. Contact Discovery resume now applies the existing `FIRST_CONTACT_EXISTS` guard, and
  resume claims share the research-row transaction fence with first-contact activation. The final
  canonical proof passed with API **66 files / 604 tests** (5 skipped), Web `verify:web`
  **37 files / 293 tests**, and Playwright **90/90**. Read-only verification confirmed the actual
  Spanish research remains eligible for a fresh rerun: published 63-company run with 23 technical
  failures, no active run and no first-contact execution. No real Spanish rerun, paid provider
  call, communication activation, email send, schema migration, production deployment, commit or
  push occurred. Evidence:
  [SDR-022 §15](SDR-022-contact-discovery-provider-rate-limit-resilience.md#15-acceptance-corrections--first-contact-activation-consistency).

- 2026-12-16 — **SDR-022 closed `DONE / HUMAN_APPROVED`**: the owner accepted both the
  provider-resilience implementation and the additional first-contact activation safeguards.
  The closure commit and push to `origin/main` are part of this standard closure. The final
  canonical proof passed with API **66 files / 604 tests** (5 skipped), Web `verify:web`
  **37 files / 293 tests**, and Playwright **90/90**. DEV verification confirmed the running API
  returns `PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE` for the Spanish publication, the Web app
  serves the research page with the corrected compiled chunks, and the actual Spanish research
  remains untouched and eligible for a future fresh rerun. No real Spanish rerun, paid provider
  call, communication activation, email send, production deployment or schema/migration change
  occurred. Evidence:
  [SDR-022 §16](SDR-022-contact-discovery-provider-rate-limit-resilience.md#16-closure-2026-12-16).
