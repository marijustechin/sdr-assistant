# SDR-012 — First Contact Execution

## 1. Task ID and status

`SDR-012` — `DONE / HUMAN_APPROVED` (technical acceptance; commercial sending not authorized).

This is the umbrella task for autonomous first-contact execution. It records the accepted
architecture and product decisions. Implementation is delivered in separately assigned
milestones; only the milestone registered as active may be implemented. At registration
time that milestone is `SDR-012.1 — First Contact Execution Core`.

## 2. Objective

Enable the assistant to initiate the owner-authored initial commercial email to the
research's prepared recipients without per-company human intervention: start now or at a
specific date and time, send at a configured interval, enforce previous-contact,
suppression and opt-out rules, persist every delivery attempt, and present progress,
results and failures. One initial contact per company per research, no follow-ups, no
review queue, no campaign/CRM infrastructure.

## 3. Accepted architecture

Approved by the human owner on 2026-11-29 as the implementation basis of the SDR-012
engineering consultation:

- PostgreSQL-backed execution state.
- Persisted `scheduledAt` and `nextSendAt`.
- Lightweight in-process scheduler (no new infrastructure or dependency).
- Durable execution ownership and recipient status fencing.
- Persistent delivery-attempt records.
- Global communication suppression.
- Local `SMTP_SEND` communication persistence.
- Reuse of the existing mailbox, communication-history, semantic assessment, recipient
  queue and SMTP components.

## 4. Accepted product decisions

- Start now or schedule a specific date and time.
- Default interval 5 minutes, allowed range 1–120 minutes.
- One initial outreach attempt per company within a research.
- No automatic follow-ups.
- No automatic retries of SMTP attempts.
- No `NEEDS_REVIEW` queue.
- Pause, resume and cancel are supported.
- Restart, including restart after cancellation, preserves previous delivery attempts.
- `SENT` and `UNCERTAIN` are never automatically retried.
- SMTP verification is required.
- The recipient queue and campaign composition are frozen from Start/Schedule.
- Historical delivery records are preserved even when a newer Stage 05 publication exists.
- Multiple research executions may coexist, but actual SMTP exchanges are serialized.
- Global suppression is independent of a research.
- IMAP `APPEND` and automatic hard-bounce suppression are deferred.

## 5. Eligibility policy

Use the existing deterministic communication-history contract and the existing semantic
previous-contact service.

- `SUPPRESSED` or `OPTED_OUT`: block.
- `SAME_SUBJECT` or `SIMILAR_SUBJECT`: skip.
- `UNCERTAIN` or `INVALID`: skip.
- Unverifiable relevant history: skip.
- Inbound-only previous communication: skip in V1.
- `DIFFERENT_SUBJECT`: potentially eligible.
- `NO_EVIDENCE`: potentially eligible, with declared history coverage.

A previous response concerning a different historical offer does not by itself invalidate
`DIFFERENT_SUBJECT`. Newly discovered or active communication is reassessed with
authoritative history before sending. Neither `DIFFERENT_SUBJECT` nor `NO_EVIDENCE` is an
unconditional sending authorization: the independent sending-policy gate must also allow
the send, and real commercial activation requires separately approved
jurisdiction-specific policy.

## 6. Milestones

| Milestone | Content | Status |
| --- | --- | --- |
| SDR-012.1 | First Contact Execution Core — durable state, recipient lifecycle, preflight, eligibility, delivery attempts, suppression, local outbound persistence, scheduler/recovery, queue and composition protection, synthetic proof. Backend only; no live activation. | `DONE / HUMAN_APPROVED` |
| SDR-012.2 | API surface and Communication-tab presentation, including start/schedule, progress, results, suppression management. | `DONE / HUMAN_APPROVED` |
| SDR-012.3 | Apply the pending migration locally, restart API/web, and perform read-only live UI acceptance without activating sending; bounded suppression-state and layout corrections after owner inspection. | `DONE / HUMAN_APPROVED` |
| SDR-012.4 | Versioned Lithuania-only B2B sending policy, evidence gating, sender/transparency footer and reply-based opt-out; live sending remains disabled. | `DONE / HUMAN_APPROVED` (policy inactive) |
| SDR-012.5 | Read-only recipient eligibility evidence analysis. | `DONE / HUMAN_APPROVED` |
| SDR-012.6 | Stage 04 evidence consumption, recipient normalization, inactive Lithuania policy v2, and per-send opt-out freshness. | `DONE / HUMAN_APPROVED` (v2 inactive) |
| SDR-012.7 | End-to-end dry run against the 71 persisted Thermo Abachi recipients using the real PostgreSQL evidence adapter and production eligibility logic, with a temporary isolated v2 policy and effective-address UI support. | `DONE / HUMAN_APPROVED` |
| SDR-012.8 | Controlled demonstration: isolated synthetic research, three owner-approved recipients, demonstration-only policy, transport allowlist and real SMTP via the existing verified account. Commercial policy remains disabled. | `DONE / HUMAN_APPROVED` (3/3 received; execution completed) |
| SDR-012A | Commercial Sending Policy Activation — approved Lithuania v2 and Latvia policies, controller/privacy/LIA documentation, final eligibility verification and controlled commercial activation. | `TODO` — not started |

The owner accepted SDR-012.1–.8 on 2026-11-30. This is **technical acceptance of the
implementation and controlled demonstration**, not commercial sending authorization.
SDR-012A remains separately pending; commercial activation and Latvia policy are not
authorized by this document.

## 7. Authority and constraints

- The root authority is [AGENTS.md](../../AGENTS.md); [PRODUCT.md](../../PRODUCT.md) is the
  approved product requirements document.
- `apps/api/src/modules/research` (Stage 01–04 and the frozen research implementation) is
  not modified by this task.
- No live LLM request, mailbox synchronization, email sending, frontend change, database
  migration application, dependency change, commit or push is authorized by this umbrella
  task or by SDR-012.1.
- Real commercial sending remains unauthorized until a separately approved
  jurisdiction-specific sending policy exists; the default policy gate fails closed.

## 8. Proof command

This umbrella document defines no separate proof. The active milestone documents define
their single proof commands: SDR-012.1 and SDR-012.2 for the implementation, and SDR-012.3
for the read-only deployment acceptance. Each was executed once for its milestone.

## 9. Remaining limitations or blockers

- Mailbox-history coverage is incomplete: one synchronized mailbox, a short observed
  history, unsynchronized periods, other mailboxes and other channels. The known Consolva
  example remains a false negative, so "no evidence" is not proof of no prior contact.
- No live activation exists. The first-contact scheduler is disabled by default and the
  sending policy gate fails closed. SDR-012.2 registers the module, exposes the API and
  Communication-tab presentation, and SDR-012.3 has deployed the schema and started the
  actual application, but the unconfigured policy still displays the blocker and disables
  Start. Real activation remains a later authorized milestone.
- The SDR-012.1 additive migration is now deployed in the local `sdr_assistant` database
  (19/19 applied, 0 unfinished) after a verified protected backup. The API and web are
  healthy and the read-only live UI acceptance passed. No commercial sending, SMTP, LLM
  request or first-contact execution was activated, and the recipient queue remains 71
  `PREPARED` rows.
- Migration deployment is complete, but an approved live policy document, scheduler
  activation and real sending remain later milestones. The live acceptance is read-only; the
  existing mailbox scheduler performed its normal automatic startup IMAP catch-up and did not
  alter the prepared queue. Owner acceptance of the deployed UI is pending.
- The post-deployment bounded UI corrections added persisted suppression state and
  `Unsuppress` for manual domain entries, fixed the first-contact form/list layout, and kept
  independent email/opt-out suppressions and recipient histories untouched. The real
  `consolva.lt` suppression remains. The frontend proof (`verify:web` 274 tests plus 12
  focused Playwright scenarios) passed; no backend, policy, execution or delivery change was
  made.
- The Lithuania B2B policy v2 revision is prepared but **inactive**: it consumes the persisted
  Stage 04 profile, normalizes encoded/role mailboxes, uses profile-sourced cross-domain
  ownership and distinguishes explicit/corroborated/insufficient/foreign evidence. The
  read-only comparison on the current 71 recipients is 9 → 17 policy-eligible, with 8 newly
  eligible; the effective execution ceiling is about 10 after existing previous-contact
  evidence. No policy document is configured, the module still uses the fail-closed default,
  and no execution/send exists. Per-send incremental account synchronization now checks
  objection freshness before each exchange and fails closed if it cannot complete.
- The SDR-012.7 read-only dry run against the real 71-recipient queue and PostgreSQL evidence
  adapter produced **17 policy-eligible** and **10 final potentially eligible** recipients
  with complete history coverage. Consolva remains `DOMAIN/MANUAL` suppressed; six prior-contact
  cases require a live semantic call and were conservatively excluded without fabricating
  decisions. No execution or delivery attempt was created. The Communication queue now shows
  the prepared address and, where v2 selects one, the effective delivery address; the send
  path records that effective address in delivery attempts and outbound history.
- SDR-012.8 executed the isolated demonstration with three synthetic companies and the
  owner-approved addresses; all three emails were received, three `SMTP_SEND` history rows
  and three successful attempts were recorded, and no commercial attempt occurred. The
  execution now completes immediately after the final recipient instead of waiting for the
  next scheduled tick; duplicate limitation strings are deduplicated before rendering.
  Commercial `FIRST_CONTACT_LITHUANIA_B2B_POLICY` remains unset and both commercial
  researches remain blocked.
- Live activation and legal acceptance remain later milestones. No live SMTP, LLM, external
  enrichment, mailbox synchronization, migration or recipient rewrite occurred.

## 10. Final status

`DONE / HUMAN_APPROVED` — technical acceptance of the first-contact implementation and
controlled demonstration is recorded. SDR-012.1–.8 are complete; the demonstration execution
is `COMPLETED` and its delivery/history records are preserved. Commercial sending is **not**
authorized: the Lithuania commercial policy is unconfigured, v2 remains inactive, Latvia has
no sending policy, and SDR-012A is a separate `TODO` activation task. No commercial
activation, policy approval or commercial sending has occurred.

