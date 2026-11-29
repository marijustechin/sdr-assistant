# SDR-011 — Mailbox Synchronization and Previous Communication Awareness

## 1. Task ID and status

- **Task ID:** SDR-011
- **Title:** Mailbox Synchronization and Previous Communication Awareness
- **Status:** `READY_FOR_HUMAN_REVIEW` — the owner accepted the engineering assessment and the
  product decisions below on 2026-11-28, the bounded read-only provider probe (SDR-011.1, §8) is
  complete, the authorized SDR-011.2 acquisition and persistence implementation passed its single
  canonical proof (§13), the authorized SDR-011.3 live deployment and import acceptance (§14)
  completed with no failures, and the authorized SDR-011.4 automatic scheduling and account UI
  passed its single canonical proof (§15). The authorized SDR-011.6 deterministic communication
  history index and internal previous-contact contract passed its single canonical proof (§16);
  SDR-011.7 then applied its additive migration locally, rebuilt the index and passed live
  acceptance (§17). Both additive migrations are applied locally after verified protected backups;
  108 existing messages were imported with one clean incremental run. A lightweight scheduler,
  global frequency setting, manual **Check mail now** action, compact account status, and an
  internal research-specific previous-contact contract now exist. Semantic classification, a
  previous-contact HTTP/UI surface, and sending still do not. Human acceptance is required before
  any closure, commit, further stage or live production deployment elsewhere.
- **Registry:** [README.md](README.md)
- **Checkpoint at start:** `3957d25` (`feat: complete email composition and test email sending`),
  the accepted SDR-010 scope. The working tree is the implementation baseline; it contains the
  same pre-existing untracked research/tooling artifacts recorded in earlier task records.
- **Execution mode:** SDR-011.2 used synthetic fixtures and mocked IMAP readers only. SDR-011.3
  was separately authorized and performed the local migration deployment and one live mailbox
  import plus one incremental run, using the actual implemented service. SDR-011.4 used mocked
  IMAP connections, synthetic accounts, controlled time and the Playwright mock API; it performed
  no live mailbox synchronization, database write, email send, IMAP `APPEND` or commit. SDR-011.6
  used synthetic fixtures plus one read-only, in-memory dry run over the authoritative messages;
  it performed no index migration deployment, live mailbox import, live database write, IMAP
  connection, semantic/LLM call or commit. SDR-011.7 was separately authorized for live database
  deployment and index acceptance: it created and verified a protected backup, applied the
  additive index migration, rebuilt the index twice, restarted the local application services and
  executed the internal contract. It initiated no mailbox import, sent no email, made no semantic/
  LLM call, changed no source, and made no commit.
- **Research Implementation Freeze:** fully active. `apps/api/src/modules/research`, Stage 01–05,
  prompts, providers, orchestration and research results are untouched.

## 2. Objective

Deliver mailbox synchronization and previous-communication awareness so that, before any future
first-contact sending:

- existing mailbox history, including received and sent messages, is imported once;
- subsequent runs synchronize only new messages;
- all configured enabled email accounts are supported;
- automatic synchronization runs globally once or twice daily;
- each enabled account offers a manual **Check mail now** action;
- messages and conversation relationships are preserved in PostgreSQL independently of mailbox
  deletions;
- messages are associated with companies and researches when supported by evidence;
- previous outreach about the same or a sufficiently similar commercial subject is recognized
  before first-contact sending;
- no automatic follow-up is ever created for a company that did not respond.

SDR-011 supplies the history and the previous-contact contract. SDR-012 performs first-contact
sending; SDR-013 performs reply intelligence and continuation.

**Stage history:** SDR-011.1 was the bounded read-only IMAP probe (§8). SDR-011.2 is the mailbox
acquisition and persistence implementation recorded in §13; it is the only code delivered by this
task so far.

## 3. Accepted product decisions

Recorded from the owner's acceptance on 2026-11-28:

- Full Sent history is imported.
- Full Inbox metadata is imported, with a configurable 24-month body lookback.
- Message bodies are encrypted at rest.
- Attachment content is not imported; attachment metadata only.
- Historical communication records are preserved independently of mailbox deletions.
- Automatic synchronization runs once or twice daily, default twice.
- Each enabled account has a manual **Check mail now** action.
- No mailbox browsing UI is added at this stage.
- No new dependencies unless demonstrated necessary.
- The conservative company-level prior-contact block is acceptable **only as an interim
  safeguard**.
- Semantic comparison of previous commercial subjects **must be implemented before real
  automated first-contact sending**. The interim block must not be replaced by a heuristic that
  presents itself as semantic comparison.

`PRODUCT.md` is unchanged by this stage. The stronger interim rule and the semantic precondition
are recorded here and in the registry note.

## 4. Authorized scope and paths

### Authorized for this stage (SDR-011.1)

- Create this task record and register SDR-011 in [README.md](README.md).
- Perform one bounded, read-only IMAP probe against the enabled business account, reusing the
  stored encrypted IMAP credential, `SystemMailDestinationResolver`, the mail port allowlist and
  the ImapFlow connection pattern.
- Use a temporary harness inside the repository; remove it after the probe.
- Report aggregate findings without private message content, addresses, credentials, subjects or
  Message-IDs.

### Implemented scope (SDR-011.2)

- `apps/api/prisma/schema.prisma` plus one additive migration
  (`20261128193000_add_mailbox_sync`).
- `apps/api/src/modules/mailbox-sync/**`: read-only IMAP adapter, folder discovery, message
  identity/threading, body extraction, encryption, persistence port, Prisma adapter and the
  acquisition service.
- `apps/api/src/app.module.ts` module registration.
- `apps/api/.env.example`: `MAILBOX_INBOX_BODY_LOOKBACK_MONTHS`.
- Focused backend tests using synthetic mailboxes, an in-memory persistence port and a fake
  read-only IMAP reader.
- This task record and the registry note.

**Not part of SDR-011.2:** no controller/manual endpoint, no scheduler, no settings registry
change, no web page, no Playwright mock, no `docs/system/mailbox.md`, no association or
previous-contact module, and no changes under `apps/api/src/modules/research/**`.

## 5. Explicit exclusions

- No live mailbox import in SDR-011.2; every test uses a synthetic mailbox and a fake reader.
- No live migration deployment and no live database write; the additive migration is authored
  only.
- No automatic synchronization scheduler, manual endpoint or status endpoint yet.
- No mailbox browsing, message list, subject/body list or message-detail UI.
- No email sending, first-contact execution, follow-up scheduler, automatic reply or delivery
  simulation.
- No IMAP `APPEND`, `STORE`, `EXPUNGE`, `MOVE`, `COPY`, delete or flag change.
- No attachment content download or storage.
- No provider or LLM call; no semantic classification or previous-contact analysis.
- No logging or reporting of real addresses, credentials, subjects, bodies or Message-IDs.
- No research-module, prompt, provider, stage or research-result change.
- No new dependency, dependency upgrade or architecture change.
- No modification of the pre-existing untracked artifacts; no commit or push.

## 6. Acceptance criteria

### Probe stage (SDR-011.1)

- Connection and authentication succeed through the existing TLS, DNS/public-address, port and
  credential infrastructure, or fail with a safe classification.
- Available folders and special-use flags are reported.
- INBOX and Sent are identified.
- Message counts are reported.
- UIDVALIDITY and UIDNEXT are reported.
- The available history date range is reported where cheaply obtainable.
- Envelope and Message-ID availability are measured.
- In-Reply-To and References availability are measured.
- text/plain and text/html part discovery is measured.
- Decoded text-part retrieval succeeds for one sampled message.
- The recent SDR-010 test email is checked against Sent.
- Access is read-only; no flag change, deletion, move, APPEND, send, attachment download or
  complete import occurs.
- No private message content, real address, credential or confidential subject is logged or
  reported.
- No database write and no provider/LLM call other than the IMAP probe occurs.

### Implementation stage (acquisition/persistence verified in §13)

The acquisition and persistence criteria below are satisfied by SDR-011.2; the proof evidence is
in §13. Semantic comparison, association/previous-contact, the scheduler, manual action and UI
remain future stages and were not part of this authorization.

- All enabled accounts are synchronized; disabled accounts are skipped but their existing history
  remains queryable.
- Initial import covers full Sent and full Inbox metadata; bodies follow the configured lookback.
- Incremental runs fetch only new UIDs.
- A UIDVALIDITY change triggers a safe full rescan without duplication.
- Messages are deduplicated by a per-account identity key and thread relationships survive.
- Interrupted runs resume without loss or duplication.
- Messages link to companies/researches only with deterministic header evidence.
- `HISTORY_INCOMPLETE` is returned when outbound history cannot be proven complete.
- Same-product prior contact is recognized deterministically; any other prior outbound is blocked
  by the interim conservative rule.
- Semantic comparison is required before real automated first-contact sending.
- No automatic follow-up is created.
- No body is exposed over HTTP; bodies are encrypted at rest.
- No research code or research behavior changes.

## 7. Accepted design summary

### Modules

- `mailbox-sync`: read-only IMAP acquisition only. It knows nothing about researches or products.
  **Implemented in SDR-011.2.**
- `communication-history`: deterministic association and the previous-contact contract. It never
  opens IMAP. **Not implemented yet; belongs to the next stage.**
- Semantic subject comparison is a separate, explicitly authorized component. It is not part of
  synchronization and must not run during import.

### Data model (accepted full-task design; SDR-011.2 implements the first three tables)

| Table | Purpose |
| --- | --- |
| `mailbox_sync_accounts` | Per-account IMAP fingerprint, folder discovery, status, lease, retry state, last counts. |
| `mailbox_sync_folders` | Per-account/role cursor: path, UIDVALIDITY, last UID, UIDNEXT, initial-import completion. |
| `communication_messages` | Append-only canonical history: source, direction, identity key, Message-ID, thread key, References/In-Reply-To, participants, subject, dates, location, encrypted body. |
| `communication_message_links` | Message → research/company link with match type and evidence. **Not implemented in SDR-011.2.** |

Key rules:

- UIDs and UIDVALIDITY are stored as `BigInt` (or decimal strings), never Prisma `Int`.
- Identity is `Message-ID` when present, otherwise a synthetic hash of stable headers; unique per
  account. This prevents duplicates across folders, retries and UIDVALIDITY changes.
- Threading uses the root of `References`, then `In-Reply-To`, then the message's own identity.
  Subject-based threading is not used.
- Bodies are decoded text, capped, encrypted with the existing AES-256-GCM key helper; HTML and
  attachment bytes are not stored.
- Links are derived data and are rebuilt idempotently. No Prisma relation is added to the frozen
  research models in V1; `researchId`/`leadQualificationResultId` remain scalar references.

### Synchronization

- Sent first, then Inbox; `getMailboxLock(..., { readOnly: true })` only.
- Folder discovery through `client.list()` special-use flags; INBOX by path/name, Sent by
  `\Sent`; ImapFlow's localized-name fallback is used for name-detected folders.
- Chunked metadata fetch plus text-part download; any attachment part is skipped. A chunk is
  persisted with its cursor in one transaction.
- Cursor is `lastUid + 1 : uidNext - 1`; UID ranges are never fetched with `*` because `*` means
  the highest UID. UID gaps are normal and progress is counted from imported rows, not UID
  arithmetic.
- UIDVALIDITY change or an IMAP configuration-fingerprint change resets the cursor and rescans;
  old rows remain.
- Leases, transactional cursors, bounded retries, startup recovery and per-account isolation.
- Read-only import never marks messages read.

### Previous-contact awareness

- Inbound linking uses only the `From` address/domain; outbound linking uses only `To`/`Cc`.
- Evidence sources: all Stage 05 decisions (accepted and excluded), `ResearchRecipient` primary and
  alternative addresses, and the final result's company domains as fallback.
- Public consumer mailbox domains require an exact known address, not a domain-only match.
- Thread expansion attaches replies to the research linked to the outbound message.
- `NEVER_CONTACTED`, `CONTACTED_SAME_SUBJECT`, `CONTACTED_RELEVANT`, `CONTACTED_DIFFERENT`,
  `HISTORY_INCOMPLETE`.
- Same `productId` or identical normalized product name is deterministic
  `CONTACTED_SAME_SUBJECT`. Any other prior outbound is conservatively `CONTACTED_RELEVANT` until
  the semantic component exists.
- `HISTORY_INCOMPLETE` when any enabled account's Sent initial sync is incomplete or Sent is
  missing; this blocks sending.
- SDR-011 has no send path and no follow-up job.

### Sent and SMTP

- The existing SMTP sender does not copy sent mail to Sent and does not persist the transport
  Message-ID.
- SDR-012 must record every outbound message locally with its generated Message-ID and research
  link at send time; Sent import then deduplicates by Message-ID.
- An optional, explicit, deduplicated IMAP `APPEND` to Sent is a later product decision; not part
  of SDR-011.

### Scheduling and UI

- In-process scheduler plus startup catch-up; no `@nestjs/schedule` dependency.
- Frequency setting `1` or `2` per day, default `2`; interval-based, not fixed clock times.
- Per-account `nextAttemptAt`, lease and backoff; authentication failures back off to avoid
  provider lockout.
- Manual action is asynchronous (`202`), with a status endpoint polled by the UI.
- UI scope: per-account sync status and **Check mail now** only.

## 8. Verification result — read-only IMAP probe (2026-11-28)

### Execution

- **Command:** `node tmp-imap-probe.mjs`, run from `apps/api` against the only enabled email
  account. The temporary harness was removed after the run and is not part of the repository.
- **Exit code:** `0`.
- **Started:** `2026-11-28T17:24:22.797Z`; **duration:** 1,297 ms (one IMAP connection).
- **Supplementary read-only database check:** the latest `research_test_email_sends` row and its
  account relation. Only status, timestamp, failure code, attachment count and enum/boolean
  values were read; no recipient or subject was reported.
- **Read-only evidence:** both mailbox probes reported `readOnly: true`; the harness issued no
  `STORE`, `EXPUNGE`, `MOVE`, `COPY`, `APPEND` or send; no attachment part was downloaded; no
  message source was stored; the process disconnected in `finally`.

### Observed facts

| Observation | Result |
| --- | --- |
| Enabled accounts | 1; IMAP verification status `VERIFIED` |
| Security configuration | IMAP `TLS`, allowed port, destination resolved to a public address, strict certificate validation, authentication succeeded |
| Connection | 417 ms |
| Capabilities | `SPECIAL-USE`, `CONDSTORE`, `QRESYNC`, `UIDPLUS`, `MOVE`, `IDLE`, `NAMESPACE` |
| Folders | 7 total, 7 selectable, 0 unselectable; 6 special-use folders; 1 other selectable folder (name withheld) |
| Special-use | `\Inbox` (detected by name), `\Sent`, `\Drafts`, `\Archive`, `\Junk` (folder named `spam`), `\Trash` (all by extension except INBOX) |
| INBOX identification | Found; path `INBOX` |
| Sent identification | Found; exactly one `\Sent` candidate, detected by extension |
| INBOX counts | 21 messages; UIDVALIDITY `1790149923`; UIDNEXT `23` |
| Sent counts | 87 messages; UIDVALIDITY `1790149927`; UIDNEXT `90` |
| INBOX history | oldest `2026-09-30T08:08:15.000Z`; newest `2026-10-13T11:09:55.000Z` |
| Sent history | oldest `2026-09-30T07:44:20.000Z`; newest `2026-10-13T11:18:42.000Z` |
| Envelope sample (10 per folder) | Message-ID 10/10 in both; In-Reply-To 9/10 INBOX and 4/10 Sent; References 10/10 INBOX and 4/10 Sent; From/Subject/Date 10/10 in both |
| Body parts (10 per folder) | text/plain 10/10 in both; HTML-only 0; no usable text 0; attachments 0 |
| Decoded text retrieval | succeeded from a `text/plain` part; 791 bytes / 764 characters; non-empty; 89 ms; not truncated at the 256 KiB cap |
| SDR-010 test email | one `SENT` record at `2026-11-28T17:00:06.986Z`, attachment count 1, through the enabled account |
| Test email in Sent | **not found**: full Sent folder searched (87/87 messages); 0 subject matches, 1 recipient-only match, 0 subject+recipient matches; newest Sent message is 46 days older than the test send |
| Failures / warnings | none |

No private message bodies, real addresses, credentials, subjects, Message-IDs or the non-standard
folder name were reported. The 764-character decoded text was read into memory only; just its
length and non-emptiness were measured, and it was discarded.

## 9. Findings and design confirmation

### Confirmed

1. **Existing security infrastructure is sufficient.** The stored encrypted IMAP credential
   decrypted in memory, the public-address resolver accepted the host, TLS certificate validation
   passed, authentication succeeded, and the session was read-only. No new security mechanism is
   needed for synchronization.
2. **Folder discovery is reliable through ImapFlow.** `\Sent` was reported by the server
   extension and there is exactly one candidate. INBOX was found by path/name. No custom
   localized-folder table is needed; `specialUseSource` should be persisted for diagnostics.
3. **Full import is operationally cheap for this account.** Inbox and Sent together contain 108
   messages over roughly two weeks. The 24-month body lookback covers every current message, so
   the lookback has no effect on this mailbox today.
4. **UID gaps are real.** INBOX has 21 messages with UIDNEXT 23 and Sent 87 with UIDNEXT 90.
   The cursor must be UIDNEXT-based and progress must be counted from imported rows, not from
   `lastUid - firstUid`. The planned range `lastUid + 1 : uidNext - 1` remains correct.
5. **Threading evidence is strong.** Message-ID is present in every sampled message; References
   are present in all sampled INBOX messages and in the Sent messages that are replies. RFC 5322
   threading remains the correct choice; no subject fallback is needed.
6. **The ImapFlow-native body path works.** Every sampled message exposed a `text/plain` part and
   the decoded download succeeded. No MIME-parser dependency is justified by this probe. The probe
   counted HTML-only messages (none) but did not separately count `text/html` parts alongside a
   `text/plain` alternative, so the HTML fallback remains a fixture-tested path rather than a
   live-observed one.
7. **The provider does not appear to save SMTP-submitted mail to Sent.** The SDR-010 test email
   was sent successfully through the enabled account, but the complete 87-message Sent folder
   contains no message matching its subject and recipient. This confirms the most important
   design assumption: the application must persist every outbound message itself in SDR-012.
   `APPEND` to Sent is the only way to make app-sent mail visible in this mailbox, and it must be
   an explicit, deduplicated SDR-012 decision.
8. **Capabilities do not change the design.** CONDSTORE/QRESYNC are available but flag
   synchronization remains unnecessary. UIDPLUS makes a future, explicit `APPEND` safe. MOVE is
   irrelevant because synchronization never moves mail.
9. **No attachment behavior was exercised.** The sample contained no attachments, so attachment
   counting and text-part selection around attachments still need fixture tests. No attachment
   content was downloaded, by design.

### Refinements recommended before persistence

1. **Store `specialUseSource`** for each discovered folder, so a name-detected folder is visible in
   diagnostics; do not replace the server's special-use signal with our own guess.
2. **Add fixture tests for HTML-only, multipart/alternative, multipart/mixed with attachments,
   `message/rfc822`, and no-usable-text messages.** The live sample proves only the common
   `text/plain` case.
3. **Add an explicit SDR-012 decision on Sent completeness.** Either accept that app-sent mail is
   missing from the human's Sent folder, or implement a deduplicated IMAP `APPEND` using the
   available UIDPLUS capability. Do not assume the provider will do it.
4. **Reconfirm that this is the intended business mailbox.** Its newest message predates the
   SDR-010 test send by 46 days. If the owner uses a different mailbox for business
   correspondence, the previous-contact history would be incomplete and the account selection
   must be corrected before persistence.
5. **Keep the pre-campaign sync in SDR-012.** A once- or twice-daily sweep can be stale; the
   no-repeat guarantee needs a fresh Sent check when a campaign is armed. The residual
   in-campaign race should be stated in SDR-012.
6. **Do not weaken the conservative block without the semantic component.** The probe does not
   provide semantic evidence; the interim company-level block remains the only safe V1 rule.

## 10. Remaining limitations and blockers

- **Both additive migrations are deployed locally.** The ledger is **17/17 applied / 0 unfinished**
  after SDR-011.7 applied the communication-history index migration. The protected backups and
  local database effects are recorded in §14 and §17. Deployment elsewhere, a rollback or a further
  schema change still requires separate authorization and a protected backup.
- **The SDR-011.2 proof was synthetic, but SDR-011.3 exercised the production adapters.** The
  Prisma persistence adapter, the real ImapFlow reader and the live database were used for the
  import and incremental run. Unit-level edge cases remain covered by the synthetic suite; a
  broad provider matrix is still unverified.
- **One live mailbox has been imported.** The enabled PremiumTimberHub business mailbox completed
  a full import and one incremental run. Large mailboxes, shared mailboxes, aliases, STARTTLS,
  unusual BODYSTRUCTURE shapes, and a different provider remain unverified. The provider-specific
  Sent behavior is the one recorded by the probe.
- **The scheduler is in-process.** It runs only while the API process runs, sweeps accounts
  sequentially, and has no distributed election. A second API instance would tick too, but the
  per-account lease still prevents overlapping synchronization; there is no single global owner.
- **The frequency is an interval, not a chosen clock time.** "Once daily" means 24 hours after the
  last success, and "twice daily" means 12 hours; changing the setting takes effect on the next
  tick and does not move stored cursors.
- **No run history exists.** The status endpoint reports the current/last attempt, counters,
  cursors and a safe failure code, not a list of past runs. A large mailbox can delay later
  accounts in the same sweep.
- **Retry policy is intentionally conservative.** Authentication, TLS, configuration and
  credential failures back off for six hours; transient connection failures for fifteen minutes.
  A manual check bypasses the backoff, as an explicit owner action.
- **The UI polling is lightweight, not real-time.** It polls every two seconds during a run and
  every fifteen seconds while idle; there can be a short lag between the API state and the screen.
- **No live scheduler execution was part of the SDR-011.4 proof.** Scheduling and recovery were
  verified with mocked accounts and controlled time. A separate zero-import live sync at
  `2026-11-28T18:26:22.799Z` occurred before SDR-011.7, after the SDR-011.4 proof; SDR-011.7
  initiated no mailbox import, and message counts remained 108/87/21.
- **No semantic comparison exists.** A deterministic internal previous-contact contract exists,
  but no commercial subject comparison, response-intent classification or LLM call is implemented.
  Raw associated inbound replies are not genuine commercial responses until separately classified.
- **The communication index is derived and eventually consistent.** It is thread-level, has no
  research id, and is rebuilt from authoritative messages. Mailbox sync refreshes changed threads
  after success; a first query fills a missing account slice. A process crash between a successful
  sync and the index refresh, or an out-of-band message write, can leave a stale slice until a
  rebuild; `rebuildAll()` is the explicit recovery path. Index maintenance failure never fails a
  successful mailbox run.
- **SDR-012 must not rely solely on this eventually consistent index for the final send gate.** See
  §17 for the freshness recommendation: rebuild synchronously before the eligibility batch and/or
  perform the final per-company check against authoritative messages. No such gate is implemented
  in this stage.
- **The index migration is deployed locally.** The production Prisma path was exercised by two
  actual `rebuildAll()` runs and the live contract: 91 logical rows, 91 unique keys, stable digest.
  It has not been load-tested or exercised under concurrent multi-instance writes.
- **The current mailbox coverage is one synchronized mailbox and a short window.** The index keeps
  correspondence unrelated to current researches, but other mailboxes, unsynchronized periods and
  SMTP-only sends may be absent. The known Consolva example still has no evidence in the imported
  history, so the 50 no-evidence companies are not true negatives.
- **Raw and unambiguous response counts differ.** Direct-sender preference associates replies in a
  multi-company thread; the experimental strict-thread count excluded one such company. The
  contract exposes both raw associated companies and companies with at least one unambiguous
  reply (5), preserving the ambiguity rather than hiding it.
- **The contract has no HTTP or UI surface.** It is an exported internal service for the next
  authorized consumer, not a mailbox browsing feature.
- **Initial import walks UID ranges from 1 to UIDNEXT-1.** A mailbox whose UIDs begin at a large
  value can produce many empty chunk fetches. The confirmed mailbox starts near UID 1; a
  search-based starting point is a future optimization, not a correctness issue.
- **HTML conversion is intentionally lightweight.** It removes scripts/styles/tags and decodes
  common entities; it is not a full HTML parser. Text extraction for exotic HTML may lose
  formatting or content.
- **Body encryption shares the credential key.** Losing `EMAIL_ACCOUNT_ENCRYPTION_KEY` makes
  stored bodies unreadable along with the IMAP credentials; existing credential-key custody and
  backup rules therefore cover message bodies too.
- **The mailbox history is short.** Prior out-of-band communication older than
  `2026-09-30` would not be present even after a full import.
- **SDR-012/SDR-013 are not started.** The outbound-record contract, semantic component, response
  intelligence and any Sent `APPEND` remain future work.

## 11. Canonical proof command

The single proof command for SDR-011.2 is:

```text
npm run build --workspace @sdr-assistant/api && npm run test --workspace @sdr-assistant/api -- test/mailbox-message.parser.test.ts test/mailbox-sync.import.test.ts test/mailbox-sync.reliability.test.ts test/mailbox-sync.migration.test.ts
```

It performs, in order:

1. `prisma generate` and the API TypeScript build (no database connection, no
   migration deployment);
2. the focused parser/identity/body tests;
3. the initial, incremental, UID-gap, UIDVALIDITY, deduplication, threading,
   content, attachment, encryption and account-selection tests;
4. the interruption/recovery, mid-run disable/configuration-change, lease and
   stale-ownership tests;
5. the additive-migration static checks.

No live mailbox, live database, scheduler, UI, provider or LLM call is part of
this command. The command is executed once in §13.

## 12. Status after the probe stage (historical)

`IN_PROGRESS` at the end of SDR-011.1.

The engineering assessment and product decisions were recorded, and the read-only provider probe
was complete with no failures. At that point persistence implementation, migration, deployment,
semantic comparison, SDR-012 and SDR-013 were not started.

> **Update 2026-11-28:** the owner then authorized SDR-011.2 (mailbox acquisition and persistence).
> The implementation and its single canonical proof are recorded in §13; this section is the
> historical probe-stage status.

## 13. SDR-011.2 implementation and canonical proof (2026-11-28)

### Implementation decisions

- **Ports and adapters.** `MailboxSyncService` depends on `MailboxPersistence` and
  `MailboxReaderFactory`. The production adapters are `PrismaMailboxPersistence` and
  `ImapMailboxReaderFactory`; the proof uses an atomic in-memory persistence and a fully synthetic
  reader. The acquisition core imports nothing from research, Stage 05 or semantic analysis.
- **Schema.** The additive migration creates six enums and three tables:
  `mailbox_sync_accounts` (folder discovery, lease, retry state, last run),
  `mailbox_sync_folders` (per-role UIDVALIDITY/UIDNEXT/last-UID cursors) and
  `communication_messages` (append-only canonical history). UIDs and UIDVALIDITY are `BIGINT`.
  Message bodies are `BYTEA` ciphertext; attachment metadata is `JSONB`; no attachment content
  column exists.
- **Identity and threading.** `identityKey` is `mid:<canonical Message-ID>` or a synthetic
  `gen:<sha256>` for messages without one; it is unique per account. `threadKey` is the first
  `References` entry, else `In-Reply-To`, else the message's own canonical Message-ID, else the
  synthetic identity. The root message and a reply therefore share the same key. This avoids an
  implementation inconsistency where a root would have stored a `mid:`-prefixed key while a reply
  stored the bare Message-ID.
- **Folder acquisition.** Only INBOX and Sent are imported. INBOX is selected by path or
  `\Inbox`; Sent only by the RFC 6154 `\Sent` flag that ImapFlow resolves (including its localized
  name fallback). A missing Sent folder yields `PARTIAL`, not a failed Inbox import. A missing
  Inbox fails the run with `INBOX_NOT_FOUND`.
- **Import scope.** Sent is imported first and in full, including bodies. Inbox metadata is
  imported in full; Inbox bodies are downloaded only when `receivedAt` is within
  `MAILBOX_INBOX_BODY_LOOKBACK_MONTHS` (default 24, 1–120). Older Inbox messages are persisted with
  `bodyStatus = SKIPPED`, not discarded.
- **Read-only access.** The production reader uses `getMailboxLock(..., { readOnly: true })` and
  only lists, fetches metadata and downloads the selected text part. It has no `STORE`, `APPEND`,
  `MOVE`, `COPY` or `EXPUNGE` path. Attachment parts are never requested.
- **Atomic cursor advancement.** A chunk is committed by one transaction that checks the account
  is still enabled, its IMAP fingerprint is unchanged, the lease token is live, and the folder
  cursor still equals the expected value. It then inserts messages with `skipDuplicates`, advances
  the cursor and renews the lease. Any guard failure rolls the whole chunk back.
- **Lease and recovery.** A per-account lease token and expiry prevent concurrent ownership. Every
  committed chunk renews the lease; a stale token cannot commit. A crash or failed chunk leaves
  the cursor at the last committed batch, so the next run resumes. UIDVALIDITY changes, and
  IMAP fingerprint changes, reset only the cursor state and rescan; imported messages remain.
- **Body handling.** `text/plain` is preferred; `text/html` is converted with a bounded
  deterministic converter; encrypted payloads and attachment-only messages are `UNAVAILABLE`.
  Downloaded bodies are truncated at 512 KiB, then encrypted with the existing AES-256-GCM
  envelope and the existing credential key. An encryption failure is fatal and never falls back to
  plaintext. A missing part is per-message `UNAVAILABLE`; a broken connection is fatal so the chunk
  does not advance.
- **Bounded metadata.** At most 50 attachment entries, 20 references, 50 participants per list and
  2,000 subject characters are stored. Attachment metadata is filename/media type/size only.
- **SMTP reconciliation seam.** `CommunicationMessageSource` already has `SMTP_SEND`, `uid` and
  `uidValidity` are nullable, and the unique `(emailAccountId, identityKey)` is the duplicate
  boundary. A seeded `SMTP_SEND` row and its later imported Sent copy produce one row; the proof
  covers this. SDR-012 must use the same `mid:<Message-ID>` identity formula.
- **No runtime surface.** The module has no controller, scheduler, startup work or UI. Merely
  loading the API does not query the new tables.

### Changed files

```text
M  apps/api/.env.example
M  apps/api/prisma/schema.prisma
A  apps/api/prisma/migrations/20261128193000_add_mailbox_sync/migration.sql
M  apps/api/src/app.module.ts
A  apps/api/src/modules/mailbox-sync/imap-mailbox.reader.ts
A  apps/api/src/modules/mailbox-sync/mailbox-account.ts
A  apps/api/src/modules/mailbox-sync/mailbox-content-cipher.ts
A  apps/api/src/modules/mailbox-sync/mailbox-folder-discovery.ts
A  apps/api/src/modules/mailbox-sync/mailbox-message.body.ts
A  apps/api/src/modules/mailbox-sync/mailbox-message.identity.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.constants.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.errors.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.module.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.persistence.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.reader.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.service.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.tokens.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.types.ts
A  apps/api/src/modules/mailbox-sync/prisma-mailbox.persistence.ts
A  apps/api/test/mailbox-message.parser.test.ts
A  apps/api/test/mailbox-sync.import.test.ts
A  apps/api/test/mailbox-sync.migration.test.ts
A  apps/api/test/mailbox-sync.reliability.test.ts
A  apps/api/test/mailbox-sync.test-helpers.ts
M  docs/tasks/README.md
A  docs/tasks/SDR-011-mailbox-synchronization.md
```

`apps/api/src/modules/research`, Stage 01–05, prompts, providers, research results, `apps/web`,
`PRODUCT.md`, dependencies and the running database are untouched. Generated Prisma output and
`dist/` are git-ignored and not part of the change set.

### Canonical proof output

Command:

```text
npm run build --workspace @sdr-assistant/api && npm run test --workspace @sdr-assistant/api -- test/mailbox-message.parser.test.ts test/mailbox-sync.import.test.ts test/mailbox-sync.reliability.test.ts test/mailbox-sync.migration.test.ts
```

Observed (2026-11-28):

```text
✔ Generated Prisma Client (7.10.1) to .\src\generated\prisma in 259ms

 RUN  v5.1.0 C:/Users/msmig/Projektai/sdr-assistant/apps/api

 ✓ test/mailbox-sync.migration.test.ts (4 tests) 5ms
 ✓ test/mailbox-sync.reliability.test.ts (6 tests) 30ms
 ✓ test/mailbox-sync.import.test.ts (16 tests) 42ms
 ✓ test/mailbox-message.parser.test.ts (16 tests) 15ms

 Test Files  4 passed (4)
      Tests  42 passed (42)
   Duration  649ms
```

Exit code: **0**. The build produced no TypeScript errors. The five `MailboxSyncService` WARN
lines in the run are the synthetic failure-path cases (`MAILBOX_SYNC_FAILED`,
`CONNECTION_FAILED` twice, `ACCOUNT_DISABLED`, `CONFIGURATION_CHANGED`); they contain only fixture
account ids and safe codes, never message data.

### What the proof establishes

- The API builds and the generated Prisma client matches the additive schema.
- The migration creates the expected tables, identity indexes, `BIGINT` UID columns and `BYTEA`
  body column, and contains no destructive statement.
- Initial Sent/Inbox import, incremental import, repeated import and UID gaps behave correctly.
- A UIDVALIDITY change rescans without duplicating history.
- Interrupted execution leaves no partial message/cursor pair and resumes from the last commit.
- Mid-run account disable and IMAP configuration change stop the run without advancing the cursor;
  the next run recovers.
- Leases prevent concurrent ownership and reject a stale token.
- Duplicate Message-IDs across Sent/Inbox and a seeded SMTP send produce one history row.
- Threading metadata, participants, subjects, dates, plain/HTML/multipart bodies, attachment
  metadata, encrypted bodies, missing content and truncation are persisted as specified.
- Disabled accounts are skipped, and one failing account does not block another.

### Scope compliance

No live mailbox, live database, migration deployment, scheduler, manual endpoint, mailbox UI,
association/previous-contact analysis, semantic classification, LLM call, email send, IMAP
modification, new dependency, research change, commit or push occurred. All test data is
synthetic `.test` data. The only schema-database-adjacent action was `prisma generate`, which reads
the schema and writes generated code; it does not connect to PostgreSQL.

### Remaining limitations

See §10. In particular: the migration is not deployed, the Prisma adapter has not been exercised
against PostgreSQL, no live mailbox import has run, and no scheduler/manual/status/UI surface
exists yet.

### Final status

`READY_FOR_HUMAN_REVIEW` — the authorized acquisition and persistence core is implemented and the
single canonical proof passed. Human acceptance is required before any deployment, commit, next
stage or live mailbox import.

> **Update 2026-11-28:** SDR-011.3 subsequently deployed the migration and ran the live import.
> The statements above describe the SDR-011.2 stage only; §14 records the live acceptance.

## 14. Live deployment and import acceptance (SDR-011.3, 2026-11-28)

### Database preparation

- **Identity:** PostgreSQL **17.11**, database **`sdr_assistant`**, local `localhost:5433`
  (`sdr-assistant-db`). Preflight: **15/15** migrations applied and exactly one pending:
  `20261128193000_add_mailbox_sync`. Thirteen existing tables were counted and hashed before any
  change.
- **Protected backup:** `C:\Users\msmig\Projektai\_backupsForProjects\sdr-assistant-db-20261128-194931`
  (`sdr-assistant-pre-sdr-011.dump`). Size **2,626,517 bytes**; SHA-256
  `bdd21db45df9a83e3384f10e7ecd9cb7f69f589278a669dde56f6821ef9a821a`; container and host hashes
  match; **14 `TABLE DATA` entries**; a complete `pg_restore` read to `/dev/null` succeeded;
  directory ACL inheritance was removed and only the owner has full control.
- **Migration:** `prisma migrate deploy` applied **only**
  `20261128193000_add_mailbox_sync`. Ledger is **16 total / 16 applied / 0 unfinished**. The three
  tables (`mailbox_sync_accounts`, `mailbox_sync_folders`, `communication_messages`) and all six
  enums exist. Before import they were empty (0/0/0).
- **Preservation:** all **13/13** existing table counts and content hashes were identical to the
  baseline immediately after migration and again after import. No research, stage, product,
  setting, email-account, communication-setting, recipient, attachment, test-send, qualification
  run or qualification result row changed.

### Live import

The temporary harness instantiated the **actual SDR-011.2 implementation** —
`MailboxSyncService` with `PrismaMailboxPersistence`, `ImapMailboxReaderFactory`,
`MailboxContentCipher` and `defaultMailboxSyncOptions` — and called `syncAccount` for the single
enabled PremiumTimberHub business mailbox. It did not reimplement acquisition. The harness was
removed after the run.

| Check | Live result |
| --- | --- |
| Initial outcome | `COMPLETE`; no failure code |
| Initial duration | **12,379 ms** |
| Inbox / Sent message counts | **21 / 87** (108 total) |
| Unique imported messages | **108** |
| Duplicate messages suppressed | **0** in the initial import (all 108 folder messages unique) |
| Inbound / outbound | **21 / 87** |
| Messages with encrypted bodies | **108** |
| Body status | **PARSED 108**; unavailable 0, skipped 0, truncated 0 |
| Unique conversation threads | **78** |
| Messages with attachment metadata | **5** messages, **14** attachment entries; no attachment content downloaded |
| Synthetic identities | **0** (every imported message had a Message-ID) |
| Source | `IMAP` 108 |
| Sent UIDVALIDITY / last UID / UIDNEXT | `1790149927` / `89` / `90`; initial sync complete; imported 87 |
| Inbox UIDVALIDITY / last UID / UIDNEXT | `1790149923` / `22` / `23`; initial sync complete; imported 21 |
| Encrypted-body decryption | **108/108 decrypted**, 108/108 length-verified, 0 failures, 0 length mismatches (GCM integrity; no content displayed or logged) |
| Stored account state after initial run | `IDLE`, no lease, no failure code, `lastRunImported = 108` |

### Incremental synchronization

A second call to the same service completed in **584 ms**:

- outcome `COMPLETE`, **0 imported**, 0 body-unavailable;
- unique messages **108 before and 108 after**;
- both folder `UIDVALIDITY`, `lastUid`, `UIDNEXT` and `initialSyncCompleted` values **unchanged**;
- account state `IDLE`, no lease, `lastRunImported = 0`.

### Mailbox read/unread flags

Read-only flag snapshots were taken before the initial import and after both runs:

- **INBOX:** 21 messages, 21 seen, 0 flagged before and after.
- **SENT:** 87 messages, 87 seen, 0 flagged before and after.
- **Changed existing flags: 0. Added UIDs: 0. Removed UIDs: 0.**

The import did not mark any message read, unread, flagged or moved.

### Privacy and scope

No address, subject, body, Message-ID or credential appears in the report or logs. The temporary
harness and baseline file were removed; the protected backup remains outside the repository. No
attachment content was downloaded, no email was sent, no IMAP `APPEND`/`STORE`/`MOVE`/`COPY`/
`EXPUNGE` occurred, and no semantic/LLM, association, scheduler, frontend or research change was
made. No commit or push occurred. The only database writes were the authorized migration, the
108 message rows, the two folder cursors and the single account sync state row.

### Changed files for this stage

```text
M  docs/tasks/SDR-011-mailbox-synchronization.md
M  docs/tasks/README.md
```

No source, test, migration, dependency or frontend file changed in SDR-011.3; the migration file
was authored and proved in SDR-011.2. Database state and the protected backup are external effects
authorized by this stage.

### Remaining limitations

- No scheduler, **Check mail now** endpoint/status UI or mailbox browsing UI exists.
- No company/research association, previous-contact gate or semantic comparison is implemented.
- The live acceptance covers one enabled business mailbox and the provider behavior observed in
  the probe; other providers, shared mailboxes, aliases, STARTTLS and very large mailboxes remain
  unverified.
- The initial import walks UID ranges from 1; high starting UIDs could cause empty-chunk overhead.
- HTML conversion is lightweight; body encryption shares the credential key; losing that key makes
  stored bodies unreadable.
- No production deployment outside the local environment has been performed.
- SDR-012 and SDR-013 are not started.

### Final status

`READY_FOR_HUMAN_REVIEW` — the authorized migration is deployed locally, the live mailbox import
and incremental run completed cleanly, encrypted bodies were verified, existing data was preserved,
and mailbox flags were unchanged. Human acceptance is required before any commit, further stage or
additional deployment.

## 15. Automatic scheduling, manual action and account UI (SDR-011.4, 2026-11-28)

### Implementation decisions

- **Global frequency setting.** `communication.mailboxSync.frequencyPerDay` is a registered
  integer setting with allowed values **1** and **2** and default **2**. It is rendered by the
  existing registry-driven settings form on a new `/settings/mailbox` page, linked from the
  Settings overview and the Settings section navigation. The research settings page filters the
  mailbox group out so each setting appears once.
- **Lightweight scheduler.** `MailboxSyncScheduler` uses one in-process interval (60 s), no cron
  or calendar table, and performs a startup catch-up tick. Every tick reads the global frequency
  and asks `MailboxSyncService.syncDueAccounts` which enabled accounts are due.
- **Due policy.** Due means: no state, a successful run older than `24h / frequency`, a future
  `nextAttemptAt` has passed, or an execution left in `RUNNING` without a live lease. An active
  lease means running and never due. A stale `RUNNING` row resumes immediately after restart; its
  cursor makes that safe.
- **Retry policy.** Authentication, TLS, configuration, destination and credential failures receive
  a **6 h** backoff; transient connection failures receive **15 min**. The scheduler honours
  `nextAttemptAt`; a manual check may bypass it as an explicit owner action.
- **Concurrency and isolation.** The scheduler has its own overlapping-tick guard; every account
  still owns the existing per-account lease. Accounts are swept sequentially, and one account's
  failure does not stop the next. Manual starts have an additional in-process guard and are
  rejected with `409` if a lease is already live.
- **Manual action.** `POST /email-accounts/:id/check-mail` validates the account (404/409),
  starts `MailboxSyncService.syncAccount` in the background and returns **202** with
  `{status:'STARTED', startedAt}`. The HTTP request never waits for mailbox import.
- **Status.** `GET /email-accounts/:id/mailbox-sync` returns only: enabled, status, running,
  last success/attempt, next scheduled/due, last-run imported count, total/received/sent counters,
  per-folder cursor and import counts, and a safe failure code. No subject, participant or body is
  selected.
- **UI.** Each account row shows a compact status card: current state, last successful check,
  totals, new messages, next check, running progress and safe failure text. **Check mail now** is
  disabled while the account is disabled, starting or running. Active runs poll every 2 s; an idle
  page refreshes every 15 s so an automatic run becomes visible. A 60 s manual window continues
  polling even if the first status read lands just before the lease is acquired.
- **No schema or migration change.** This stage reuses the tables and fields from SDR-011.2/011.3.
  No new dependency, no live mailbox operation, no email content in the UI.

### Canonical proof

Command (single command, exit code **0**):

```text
npm run build --workspace @sdr-assistant/api && npm run test --workspace @sdr-assistant/api -- test/mailbox-sync.schedule.test.ts test/mailbox-sync.automation.test.ts test/mailbox-sync.scheduler.test.ts test/mailbox-sync.status.test.ts test/mailbox-sync.manual.test.ts test/mailbox-sync.import.test.ts test/mailbox-sync.reliability.test.ts test/mailbox-sync.migration.test.ts test/mailbox-message.parser.test.ts test/settings.test.ts && npm run verify:web && npm run e2e:web
```

Observed:

```text
API build: Prisma Client generated (7.10.1), tsc passed
API tests: 10 files, 85 tests passed, 1.75 s
Web verify:web: 29 files, 255 tests passed, typecheck/lint/format passed, 4.87 s
Playwright e2e: 61 passed (2.0 m)

Exit code: 0
```

The API WARN lines in the run are the synthetic failure-path cases
(`MAILBOX_SYNC_FAILED`, `AUTHENTICATION_FAILED`, `CONNECTION_FAILED`,
`ACCOUNT_DISABLED`, `CONFIGURATION_CHANGED`, scheduler sweep failure); they contain only fixture
account ids and safe codes.

### What the proof establishes

- The frequency registry setting accepts 1/2, defaults to 2, and is exposed through the settings
  API and the new settings page.
- Due calculation covers once/twice daily, future failure backoff, fresh success, active lease and
  interrupted `RUNNING` recovery; changing frequency changes the next due point.
- The scheduler performs startup catch-up, rereads the setting each tick, does not overlap its own
  sweeps, ticks on the interval, stops on destroy, and contains sweep failures.
- Manual start returns before a gated import completes, rejects disabled/unknown/already-running
  accounts, and delegates the HTTP routes correctly.
- Status returns counters, cursors, schedule, progress and safe failure text, and no message
  content; disabled, not-synced, running, failed and idle states render.
- Per-account failure isolation, existing cursor preservation, and lease-based protection against
  overlapping automatic/manual executions.
- The account-list UI renders all states and progress, disables the action correctly, and the
  settings page saves and reloads the global frequency.

### Scope compliance

No live mailbox synchronization, mailbox modification, email sending, IMAP `APPEND`, semantic/LLM
call, company/research association, Stage 01–05 change, scheduler calendar, new dependency or
commit occurred. The proof used mocked IMAP connections, synthetic accounts, controlled time and
the Playwright mock API. The live sync state was checked after the proof and is unchanged:
`IDLE`, last success `2026-11-28T17:50:15.790Z`, `lastRunImported = 0`, no lease. No frequency
setting row was written; the API is using the default 2. The running dev API now contains the
scheduler, but the account was not due during this work (next due with the default twice-daily
interval is approximately `2026-11-29T05:50Z`), so no live import occurred.

### Changed files for this stage

```text
M  apps/api/src/modules/mailbox-sync/mailbox-sync.module.ts
M  apps/api/src/modules/mailbox-sync/mailbox-sync.service.ts
M  apps/api/src/modules/mailbox-sync/mailbox-sync.types.ts
M  apps/api/src/modules/mailbox-sync/mailbox-sync.persistence.ts
M  apps/api/src/modules/mailbox-sync/prisma-mailbox.persistence.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.schedule.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.status.service.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.controller.ts
A  apps/api/src/modules/mailbox-sync/mailbox-sync.scheduler.ts
M  apps/api/src/modules/settings/settings.registry.ts
M  apps/api/src/modules/settings/settings.module.ts
M  apps/api/test/mailbox-sync.test-helpers.ts
A  apps/api/test/mailbox-sync.schedule.test.ts
A  apps/api/test/mailbox-sync.automation.test.ts
A  apps/api/test/mailbox-sync.scheduler.test.ts
A  apps/api/test/mailbox-sync.status.test.ts
A  apps/api/test/mailbox-sync.manual.test.ts
M  apps/web/_pages/email-accounts/ui/email-accounts-page.tsx
M  apps/web/_pages/research-settings/ui/research-settings-page.tsx
M  apps/web/_pages/settings/ui/settings-page.tsx
A  apps/web/_pages/mailbox-settings/index.ts
A  apps/web/_pages/mailbox-settings/ui/mailbox-settings-page.tsx
A  apps/web/app/settings/mailbox/page.tsx
A  apps/web/app/api/email-accounts/[id]/mailbox-sync/route.ts
M  apps/web/entities/email-account/client.ts
M  apps/web/entities/email-account/index.ts
M  apps/web/entities/email-account/model/schema.ts
M  apps/web/entities/email-account/model/schema.test.ts
A  apps/web/entities/email-account/api/mailbox-sync.client.ts
A  apps/web/entities/email-account/api/mailbox-sync.server.ts
M  apps/web/features/manage-email-account/api/action.ts
M  apps/web/features/manage-email-account/index.ts
A  apps/web/features/manage-email-account/ui/mailbox-sync-status.tsx
A  apps/web/features/manage-email-account/ui/mailbox-sync-status.test.tsx
M  apps/web/features/update-settings/api/action.ts
M  apps/web/widgets/app-shell/model/navigation.ts
M  apps/web/widgets/app-shell/model/navigation.test.ts
M  apps/web/e2e/mock-api.mjs
A  apps/web/e2e/mailbox-sync.spec.ts
M  docs/tasks/README.md
M  docs/tasks/SDR-011-mailbox-synchronization.md
```

No Prisma schema or migration file changed in SDR-011.4. The previously accepted SDR-011.2/011.3
source and database effects remain part of the same uncommitted task work.

### Remaining limitations

See §10. In particular: the scheduler is in-process and sequential, the frequency is an interval
from the last success rather than a chosen clock time, there is no run history, and the UI polls
rather than subscribing to live events. The proof deliberately exercised no live scheduled run.

### Final status

`READY_FOR_HUMAN_REVIEW` — automatic scheduling, the global frequency setting, manual **Check
mail now**, compact account status and their UI passed the single canonical proof. Human acceptance
is required before any commit, further stage or additional deployment.

## 16. Permanent communication history and previous-contact contract (SDR-011.6, 2026-11-28)

> **Stage-time note:** at the completion of SDR-011.6 the index migration was not deployed. SDR-011.7
> applied it locally in §17; statements below about non-deployment describe the SDR-011.6 state.

### Implementation decisions

- **Thread-level counterpart index.** One additively migrated table,
  `communication_thread_counterparties`, stores `(emailAccountId, threadKey, address, domain)` with
  outbound/inbound counts and first/last seen timestamps. It has **no researchId**, no message
  content and no derived company id. Exact addresses, non-public domains, threads and directions
  are therefore indexed independently of any research, including correspondence outside the
  current 71 companies.
- **Messages stay authoritative.** The index is a rebuildable projection. `rebuildAll()`,
  `rebuildAccount()` and `indexThreads()` replace the selected scope transactionally; repeated
  calls are idempotent. A first query fills an account slice that has no index rows.
- **Synchronization integration.** Successful mailbox runs collect the thread keys touched by both
  folders and call the index service after `completeAccount`. Failures never call it; an index
  failure is logged and does not turn a committed mailbox run into a failure. Full rebuild is the
  recovery path after a crash between the mailbox commit and index refresh.
- **Deterministic research query.** `CommunicationHistoryService.getPreviousContactForResearch`
  loads the research recipients and derives matches at query time. The same index serves any
  research; no research-specific association is persisted.
- **Matching order.** Outbound and inbound direct identity use exact primary email, exact
  alternative email, then a non-public company-domain match. Public mailbox-provider domains are
  never used for domain-only matching; exact addresses at such providers are still allowed.
  Inbound direct sender identity wins. Thread fallback is used only when the thread has exactly
  one outbound company. Multi-company threads are kept as explicit ambiguity; a thread-only reply
  is marked `affiliationInferred: false` and never becomes an employee claim.
- **Contract.** The service returns all research companies with previous-outbound links, associated
  inbound replies, per-message evidence (`EXACT_PRIMARY`, `EXACT_ALTERNATIVE`,
  `COMPANY_DOMAIN`, `THREAD_FALLBACK`), relevant thread summaries, ambiguity records and a
  no-evidence flag. It reports both raw associated inbound companies and companies with at least
  one unambiguous reply. Coverage includes message/thread/account counts, direction counts, date
  range, raw/associated/unresolved inbound counts, limitations and `absenceIsNotProof: true`.
- **Raw replies are not commercial responses.** The contract reports
  `commercialResponseClassification: 'NOT_CLASSIFIED'` and
  `commercialResponseCount: null`; associated inbound replies are explicitly
  `ASSOCIATED_RAW_INBOUND`. No semantic or intent classification was implemented.
- **No UI or HTTP surface.** This is an exported internal service, not mailbox browsing.

### Additive migration

`prisma/migrations/20261128213000_add_communication_history_index/migration.sql` creates the
single table, unique `(emailAccountId, threadKey, address)` constraint, domain/address/thread
indexes and an email-account foreign key. It is additive only and includes no research association.
It was **not applied** to the live database; live deployment still requires separate approval.

### Canonical proof

Command (single command, exit code **0**):

```text
npm run build --workspace @sdr-assistant/api && npm run test --workspace @sdr-assistant/api -- test/communication-history.index.test.ts test/communication-history.match.test.ts test/communication-history.integration.test.ts test/communication-history.migration.test.ts test/mailbox-sync.import.test.ts test/mailbox-sync.reliability.test.ts test/mailbox-sync.automation.test.ts test/mailbox-sync.scheduler.test.ts test/mailbox-sync.manual.test.ts test/mailbox-sync.status.test.ts test/mailbox-sync.migration.test.ts test/mailbox-message.parser.test.ts test/settings.test.ts
```

Observed:

```text
API build: Prisma Client generated (7.10.1), tsc passed
API tests: 13 files, 94 tests passed, 1.38 s
Exit code: 0
```

The WARN lines are synthetic failure-path cases and the intentional index-failure integration
case; no live mailbox or database write is involved.

### What the proof establishes

- Exact primary/alternative email, non-public domain and public-provider exact-only matching.
- Direct sender preference; thread fallback only for one-company threads; multi-company ambiguity;
  no employee inference.
- Normalized thread index, direction counts, unrelated correspondence, own-address exclusion.
- Idempotent full/account/thread rebuilds, incremental thread updates and missing-index recovery.
- Successful-sync index refresh and no refresh after failure; index failure does not fail mailbox
  sync.
- Cross-research reuse from one index; no research id in the table or migration.
- Raw inbound vs associated inbound vs unclassified commercial response, and the
  absence-is-not-proof contract.
- Synthetic 21 outbound / 5 associated / 50 no-evidence aggregate.

### Read-only dry run over the actual messages

Using the same pure index/query code in memory over the actual 108 messages (no index migration,
no mailbox import, no DB write) produced:

```text
companies:                        71
identified previous outbound:     21
raw associated inbound:            6
unambiguous associated inbound:    5
no identified previous contact:   50
ambiguous:                         1 thread / 2 messages / 2 companies
messages / threads / accounts:    108 / 78 / 1
outbound / inbound:                87 / 21
raw / associated / unresolved:     21 / 12 / 9
index rows (in memory):            91
commercial responses:              NOT_CLASSIFIED / null
known Consolva example:            0 outbound, 0 inbound, no evidence
```

This reproduces the accepted **21 / 5 / 50** experimental result for identified outbound,
unambiguous associated inbound and no-evidence companies. The additional **raw** associated
company is the direct-sender reply in the shared multi-company thread that the stricter
thread-level experiment excluded; its association is retained with `threadAmbiguous: true` and
the thread remains ambiguous. The 6/5 distinction is therefore an explanation, not a silent
change. The many external outbound messages remain in the index without a current-research
association.

This dry run is not live acceptance: the new migration is not deployed, and it used no persistent
index row. It is evidence that the deterministic contract reproduces the observed data.

### Changed files for this stage

```text
M  apps/api/prisma/schema.prisma
A  apps/api/prisma/migrations/20261128213000_add_communication_history_index/migration.sql
A  apps/api/src/modules/communication-history/communication-history.addresses.ts
A  apps/api/src/modules/communication-history/communication-history.index.ts
A  apps/api/src/modules/communication-history/communication-history.index.service.ts
A  apps/api/src/modules/communication-history/communication-history.match.ts
A  apps/api/src/modules/communication-history/communication-history.module.ts
A  apps/api/src/modules/communication-history/communication-history.service.ts
A  apps/api/src/modules/communication-history/communication-history.store.ts
A  apps/api/src/modules/communication-history/communication-history.types.ts
A  apps/api/src/modules/communication-history/prisma-communication-history.store.ts
M  apps/api/src/modules/mailbox-sync/mailbox-sync.module.ts
M  apps/api/src/modules/mailbox-sync/mailbox-sync.service.ts
M  apps/api/test/mailbox-sync.test-helpers.ts
A  apps/api/test/communication-history.test-helpers.ts
A  apps/api/test/communication-history.index.test.ts
A  apps/api/test/communication-history.match.test.ts
A  apps/api/test/communication-history.integration.test.ts
A  apps/api/test/communication-history.migration.test.ts
M  docs/tasks/README.md
M  docs/tasks/SDR-011-mailbox-synchronization.md
```

No research source, web UI, mailbox message, setting or credential was changed. No migration was
deployed and no commit was made.

### Remaining limitations

- The index migration is prepared but not deployed; production Prisma persistence has not been
  exercised against PostgreSQL. Until deployment, a scheduled sync completes but its index refresh
  logs a safe warning because the table is absent. Live acceptance requires separate authorization,
  migration application, an index rebuild and a read-only result check.
- The index is eventually consistent: a crash between mailbox commit and index refresh can leave
  a stale slice until `rebuildAll()`. Normal queries fill only entirely missing account slices.
- Coverage is one synchronized mailbox and its observed short history. Other mailboxes,
  unsynchronized periods and SMTP-only sends may be absent; Consolva remains a false negative and
  the 50 no-evidence companies are not true negatives.
- Raw associated inbound (6) and unambiguous associated inbound (5) are deliberately distinct.
  Neither is a genuine commercial response; semantic/intent classification remains unimplemented.
- The contract is internal only; no HTTP/UI surface exists.
- Thread-only association identifies continuity, not employment or commercial intent.

### Final status

`READY_FOR_HUMAN_REVIEW` — the deterministic counterpart index, mailbox-sync maintenance and
research-specific previous-contact contract passed the single canonical proof. The additive index
migration is not deployed. No commit or push occurred, and this stage initiated no live mailbox
import; the account shows a zero-import synchronization at `2026-11-28T18:26:22.799Z` that predates
this stage and left the message count at 108.

## 17. Live communication history activation (SDR-011.7, 2026-11-28)

### Database identity and backup

- **Target:** PostgreSQL **17.11**, database **`sdr_assistant`**, database user **`sdr`**, Docker
  container **`sdr-assistant-db`**, host `127.0.0.1:5433` (container 5432).
- **Preflight ledger:** 16/16 applied, 0 unfinished, exactly one pending:
  `20261128213000_add_communication_history_index`.
- **Protected backup:**
  `C:\Users\msmig\Projektai\_backupsForProjects\sdr-assistant-db-20261128-210226`
  (`sdr-assistant-pre-sdr-0117.dump`), outside the repository. Size **2,758,052 bytes**; SHA-256
  `4af9c8837b049af93bf0e0358dd7dd808b6e75eb4cc1d98c7dd812b91f46ab01`; container and host hashes
  match; **17 `TABLE DATA` entries**; `pg_restore --list` succeeded; a complete `pg_restore` read to
  `/dev/null` exited **0**. The new directory inherits the restricted `_backupsForProjects` ACL
  (owner/SYSTEM/Administrators full control, sandbox users read/execute); no ACL was modified.
- **Migration:** `prisma migrate deploy` applied only
  `20261128213000_add_communication_history_index`. Ledger is **17 total / 17 applied / 0
  unfinished**. The new table has its unique `(emailAccountId, threadKey, address)` index,
  domain/address/thread indexes and the email-account foreign key. It was empty before the rebuild.

### Index rebuild and PostgreSQL verification

The actual production classes were instantiated against PostgreSQL:
`PrismaService` → `PrismaCommunicationHistoryStore` → `CommunicationHistoryIndexService` →
`CommunicationHistoryService`. No mailbox or IMAP code was involved.

| Check | Live result |
| --- | --- |
| First `rebuildAll()` | **91 rows**, 136 ms |
| Unique `(account, thread, address)` keys | **91/91** |
| Second `rebuildAll()` | **91 rows**, 54 ms |
| Logical content digest | **identical** before/after second rebuild |
| Index table after restart | 91 rows; 91 unique keys |
| Migration ledger | 17/17 applied, 0 unfinished |
| Production Prisma path | exercised by rebuild and contract |

### Live previous-contact acceptance

Executed `CommunicationHistoryService.getPreviousContactForResearch('cmww8smxb0000z4swhooukamv')`
against the live PostgreSQL table and authoritative messages.

| Expected | Actual |
| --- | ---: |
| Research companies | **71** |
| Previously contacted companies | **21** |
| Companies with raw associated inbound | **6** |
| Companies with unambiguous associated inbound | **5** |
| Companies without identified previous contact | **50** |
| Ambiguous conversation threads | **1** |

Additional live contract values:

- Ambiguity: **1 thread**, **2 messages**, **2 companies**.
- Coverage: **108 messages**, **78 threads**, **1 account**; **87 outbound**, **21 inbound**;
  history `2026-09-30T07:44:20Z` through `2026-10-13T11:18:42Z`.
- Raw inbound: **21**; associated raw inbound: **12**; unresolved: **9**; ambiguous inbound:
  **2**.
- Commercial response classification: **`NOT_CLASSIFIED`**, count **null**.
- `absenceIsNotProof`: **true**.
- **No differences from the expected acceptance values.**

### Unrelated correspondence

The index has **91 rows** in total. **71 rows**, spanning **51 domains** and **62 threads**, are
outside the current research's 71 company domains. The index therefore contains correspondence
unrelated to the current research rather than only research-linked mail.

### Preservation

Before the migration, 16 existing tables were counted and content-hashed (messages, email accounts,
qualification runs/results, mailbox state, products, research, stage results, recipients,
attachments, communication settings, test sends and settings). After migration, after both index
rebuilds, and after the service restart, **all 16 counts and hashes are identical**. This includes:

- **communication_messages: 108** rows (87 outbound / 21 inbound).
- **research_recipients: 71** rows.
- **lead_qualification_results: 154** rows.
- **email_accounts: 2** rows; account settings unchanged.
- Research, stage-result, attachment, queue, setting and test-send rows unchanged.

No authoritative messages, research results, recipient queues or account settings were modified.

### Mailbox and service state

- The mailbox account remains `IDLE`, **no lease**, with a prior zero-import sync:
  `lastAttemptAt = 2026-11-28T18:26:22.799Z`, `lastSuccessAt = 2026-11-28T18:26:23.555Z`,
  `lastRunImported = 0`. This predates SDR-011.7.
- No mailbox import was initiated during this stage; message counts remained 108/87/21.
- The local API and web dev services were stopped and restarted from the repository with
  `npm run dev` (background job `pwsh-a5f043725ce244e4`).
- Final service health: API **`/health` → `{"status":"ok"}`**, API PID **76684**; web HTTP **200**,
  PID **91968**.
- The API startup log confirms `CommunicationHistoryModule` initialized and the mailbox routes
  loaded. The startup scheduler tick did not start a mailbox run; the account state above is
  unchanged.

### Index-freshness recommendation for SDR-012

The persisted index is intentionally eventually consistent and must not be the sole basis for an
irreversible first-contact send decision.

**Recommended, without new infrastructure:**

1. At campaign preflight, after the planned fresh mailbox sync, call the existing
   `rebuildAll()` synchronously and fail closed if it throws. This gives one fresh batch index
   (currently 91 rows, 136 ms) for candidate discovery and UI.
2. For the **final per-company send-eligibility check**, query the authoritative
   `communication_messages` rows for that candidate's exact primary/alternative addresses,
   non-public domain and thread relationships immediately before sending. Any matching inbound or
   outbound communication blocks first contact. Treat this as the definitive gate; the index is a
   performance prefilter.
3. Do not add a distributed lock, cache, or freshness service for now. If only one mechanism is
   implemented, the authoritative per-candidate query is the actual freshness guarantee; the
   synchronous rebuild is the simplest bulk preflight and already exists.

This leaves the scheduler free to run without making a send decision depend on when its last index
refresh completed.

### Changed files for this stage

```text
M  docs/tasks/README.md
M  docs/tasks/SDR-011-mailbox-synchronization.md
```

No source, test, migration, dependency, schema or frontend file changed in SDR-011.7. The migration
was already authored in SDR-011.6. Database state, the index rows and the protected backup are
external effects authorized by this stage. No full regression suite was run; only the deployment,
index, live-contract and service-health checks above.

### Remaining limitations

- The index remains eventually consistent and is not load-tested under concurrent multi-instance
  writes.
- Coverage is one synchronized mailbox and its observed short history. Other mailboxes,
  unsynchronized periods and SMTP-only sends may be absent; the 50 no-evidence companies are not
  true negatives.
- Raw associated inbound (6) and unambiguous associated inbound (5) are distinct; neither is a
  genuine commercial response until semantic/intent classification is implemented.
- The contract is internal only; no HTTP/UI surface exists.
- The SDR-012 freshness gate described above is a recommendation, not implemented in this stage.

### Final status

`READY_FOR_HUMAN_REVIEW` — the migration is applied locally, the index is populated and idempotent,
the live contract matches the expected 71/21/6/5/50/1 result, unrelated correspondence is indexed,
authoritative data is unchanged, and the restarted API is healthy. No mailbox import, send, LLM/
semantic call, source change or commit occurred. Human acceptance is required before SDR-012 or any
further deployment.

## 18. Autonomous semantic previous-contact classification (SDR-011.10, 2026-11-28)

### Task ID and status

`SDR-011.10` — `READY_FOR_HUMAN_REVIEW`.

### Objective

Provide an internal, autonomous commercial-subject assessment for companies with
identified previous communication, so SDR-012 can apply first-contact eligibility without a
per-company human review queue. The semantic result is one input to eligibility; it is not a
sending authorization.

### Authorized scope and paths

- `apps/api/src/modules/communication-history/**`
- `apps/api/prisma/schema.prisma`
- additive migration under `apps/api/prisma/migrations/`
- focused API tests and synthetic fixture under `apps/api/test/**`
- task documentation under `docs/tasks/**`

### Explicit exclusions

No live LLM request, live mailbox synchronization, email sending, recipient-queue change,
Stage 01–05 change, research-module change, dependency change, frontend change, database
migration application, live activation or Git commit/push. No real correspondence was added
to the repository.

### Acceptance criteria

1. Reusable internal semantic service with the decision values `NO_EVIDENCE`,
   `SAME_SUBJECT`, `SIMILAR_SUBJECT`, `DIFFERENT_SUBJECT`, `UNCERTAIN`, `INVALID`.
2. Versioned prompt and compact `messageAssessments` response contract using the existing
   DeepSeek Flash `llmChat` path.
3. Every message ref and evidence quote is validated; non-`UNCERTAIN` evidence is
   body-grounded; company classification is derived in application code.
4. Fail closed on provider, schema, privacy, evidence, missing-history or truncation
   failures. Never return `DIFFERENT` with incomplete/truncated relevant history.
5. SAME/SIMILAR/UNCERTAIN/INVALID skip; DIFFERENT and NO_EVIDENCE are not unconditional
   authorization. Existing opt-out always blocks and cannot be overridden.
6. Reuse cached results only when relevant messages, current product/offer, model,
   prompt/contract version and sanitized-input context are unchanged.
7. No automatic invocation from research creation, mailbox synchronization or scheduling.
8. Mocked-LLM and synthetic-fixture verification, including the accepted 20-case benchmark.

### Implementation decisions

- Added `CommunicationHistorySemanticService`, exported by `CommunicationHistoryModule` for
  explicit SDR-012 use through `assessPreviousContact({ researchId, companyDomain })`.
- Production prompt version `previous-contact-semantic-v1`; response contract version
  `message-assessments-v1`; model `deepseek-flash`; existing `llmChat` only.
- The prompt preserves SAME/SIMILAR/DIFFERENT/UNCERTAIN definitions, untrusted-content
  handling, strict one-assessment-per-message contract and body-grounded evidence.
- Opt-out is a deterministic local gate over associated inbound bodies. It runs before the
  provider, before cache reuse and before any classification. Detection is intentionally
  conservative.
- Privacy cleaning reuses multilingual signature, forwarded-message, legal-entity, URL,
  email, phone and known-company/account identity removal. Known identity variants include
  message participants. Residual PII or truncation fails closed.
- Relevant outbound messages must have `PARSED`, untruncated encrypted bodies. Missing,
  unavailable, undecryptable or oversized bodies produce `INVALID`; they are never silently
  omitted. Incomplete inbound coverage for opt-out also produces `INVALID`.
- The cache is a small additive table keyed by `(researchId, companyDomain)`. It stores only
  the decision, evidence references/quotes, history coverage, safe diagnostics and version
  metadata; never raw bodies, addresses, attachments or provider output. The fingerprint
  covers message IDs/content hashes, product/offer, known identities, model, prompt/contract
  and sanitizer version. Only valid SAME/SIMILAR/DIFFERENT/UNCERTAIN results are cached;
  INVALID and opt-out results are not reused.
- No scheduler, controller or mailbox-sync hook invokes the service. Live semantic
  processing therefore requires an explicit SDR-012 call and separately authorized
  activation.

### Additive migration

`20261128224500_add_communication_semantic_assessments` adds one enum, one table, a unique
`(researchId, companyDomain)` key, a fingerprint index and a research foreign key. It does
not alter or delete existing data. The migration was authored but **not applied**; live
deployment requires separate human approval.

### Canonical proof command

```text
npm run build --workspace @sdr-assistant/api; if ($LASTEXITCODE -eq 0) { npm run test --workspace @sdr-assistant/api -- test/communication-semantic.benchmark.test.ts test/communication-semantic.test.ts test/communication-semantic.sanitize.test.ts test/communication-semantic.migration.test.ts test/communication-history.integration.test.ts test/communication-history.index.test.ts test/communication-history.match.test.ts test/communication-history.migration.test.ts test/mailbox-sync.reliability.test.ts test/mailbox-sync.migration.test.ts }
```

Actual result: **exit code 0**. Prisma Client generation and API TypeScript build succeeded;
**10 test files passed, 58 tests passed**.

### What the proof establishes

- The accepted 20-case synthetic benchmark is reproduced through the production classifier:
  **20/20**, with 5 SAME, 5 SIMILAR, 5 DIFFERENT and 5 UNCERTAIN. The fixture uses synthetic
  text only and a mocked chat function; no live model call occurred.
- Evidence validation rejects missing/duplicate references, subject-only evidence,
  null evidence for non-UNCERTAIN classifications, extra fields and incomplete-history
  DIFFERENT results.
- Deterministic aggregation, skip semantics, opt-out override, NO_EVIDENCE behavior,
  provider/schema/privacy/evidence failure handling, cache reuse, cache invalidation and
  history truncation behavior are covered by focused tests.
- Privacy tests confirm known identities, contact details, legal entities, signatures and
  forwarded headers are removed before the mocked provider receives the payload.
- Existing communication-history and mailbox-sync tests remain green.

### Changed files for this stage

```text
M  apps/api/prisma/schema.prisma
A  apps/api/prisma/migrations/20261128224500_add_communication_semantic_assessments/migration.sql
M  apps/api/src/modules/communication-history/communication-history.module.ts
A  apps/api/src/modules/communication-history/communication-history.sanitize.ts
A  apps/api/src/modules/communication-history/communication-history.semantic.classifier.ts
A  apps/api/src/modules/communication-history/communication-history.semantic.service.ts
A  apps/api/src/modules/communication-history/communication-history.semantic.store.ts
A  apps/api/src/modules/communication-history/communication-history.semantic.types.ts
A  apps/api/src/modules/communication-history/prisma-communication-semantic.store.ts
A  apps/api/test/fixtures/communication-semantic-benchmark.json
A  apps/api/test/communication-semantic.test-helpers.ts
A  apps/api/test/communication-semantic.test.ts
A  apps/api/test/communication-semantic.benchmark.test.ts
A  apps/api/test/communication-semantic.sanitize.test.ts
A  apps/api/test/communication-semantic.migration.test.ts
M  docs/tasks/README.md
M  docs/tasks/SDR-011-mailbox-synchronization.md
```

### Remaining limitations

- No live LLM, PostgreSQL migration application, mailbox import or production activation was
  performed; the cache adapter and migration are verified by build/static tests only.
- The benchmark is synthetic and small. 20/20 is benchmark agreement, not measured
  production accuracy or independent human label validation at scale.
- Opt-out detection covers associated inbound bodies and a multilingual phrase set. Absence
  is not proof that no opt-out exists; unresolved or unassociated inbound mail remains a
  limitation. SDR-012 must retain its deterministic opt-out and freshness gates.
- History completeness is limited to the linked messages and body status supplied by the
  communication-history contract. A stale index can omit messages; SDR-012's recommended
  per-candidate authoritative freshness check remains necessary.
- Privacy cleaning removes known identities, common signatures, forwarded headers and
  contact identifiers. Unknown personal names that are absent from known identities and
  signature patterns could remain; no attachment content is transmitted.
- The cache table is additive and unapplied. The API must not invoke the semantic service in
  a live environment until the migration and separate activation are approved.

### Final status

`READY_FOR_HUMAN_REVIEW` — implementation, additive migration, mocked/synthetic verification
and the canonical proof are complete. No live LLM request, mailbox sync, send, queue change,
research change, dependency change, migration application or commit occurred.

## 19. Final semantic service acceptance (SDR-011.11, 2026-11-28)

### Task ID and status

`SDR-011.11` — `READY_FOR_HUMAN_REVIEW`.

### Objective and scope

Deploy the SDR-011.10 semantic cache migration, invoke the actual implemented semantic
service once against the approved Thermo Abachi Cladding research, verify the cached second
assessment and the no-evidence path, verify application health, and record the remaining
SDR-012 integration requirements. No additional feature development, classifier tuning, full
regression, mailbox synchronization, sending, recipient-queue change or Stage 01–05 change
was performed.

### Database identity

| Item | Value |
|---|---|
| Container | `sdr-assistant-db` |
| Database | `sdr_assistant` |
| User | `sdr` |
| PostgreSQL | 17.11 |
| Host port | 5433 |

### Backup

A protected backup was created before migration:

```text
C:\Users\msmig\Projektai\_backupsForProjects\sdr-01111-semantic-acceptance-20261128\
  backup.dump
  backup.dump.sha256
  pre-migration-data.sql
  pre-migration-data.sql.sha256
  post-migration-data.sql
  post-migration-data.sql.sha256
  preflight-payload.json
  acceptance-evidence.json
```

| Artifact | Size / hash |
|---|---|
| `backup.dump` | 2,767,076 bytes; SHA-256 `e99cb5bf48ccebba4a0cdb44fbd3f5c82c0ff2bbfb76ef94dcd595e67631fe7b` |
| Pre-migration data | 14,328,927 bytes; SHA-256 `14bbf6439b8c7f9eed1a88577292618ab0ca61ddd5a4eef939586d05d688111c` |
| Post-migration data | 14,329,220 bytes; SHA-256 `29985ac5df723f7510023a648b32f07f9630b7192e479f49f1e8ba8759742f33` |
| Backup TOC entries | 117 |

The backup is outside the repository under the protected backup-directory ACL.

### Migration

Prisma reported exactly one pending migration and 18 migrations in total. Only this
migration was applied:

```text
20261128224500_add_communication_semantic_assessments
```

Result:

- Migration ledger: **18/18 applied**, 0 unfinished.
- Cache table `communication_semantic_assessments` created.
- Enum `SemanticPreviousContactDecision` created.
- Unique `(researchId, companyDomain)` key and `inputFingerprint` index created.
- Research foreign key created with cascade delete.
- Cache table initially contained **0** rows.

### Data preservation

Before and after migration:

| Table | Before | After |
|---|---:|---:|
| `communication_messages` | 108 | 108 |
| `research_recipients` | 71 | 71 |
| `lead_qualification_results` | 154 | 154 |
| `email_accounts` | 2 | 2 |
| `researches` | 4 | 4 |
| `communication_thread_counterparties` | 91 | 91 |
| `communication_semantic_assessments` | 0 | 1 (live assessment) |

The full pre/post data dumps differ only in the new migration-ledger row and the
`pg_dump` restrict nonce. No existing data row changed.

### Live acceptance selection

The live research was `cmww8smxb0000z4swhooukamv` (Thermo Abachi Cladding, Lithuania).
The contract contained **71 companies**, with **21 identified-outbound companies**. SDR-011.8
recorded **21/21 SAME_SUBJECT**. Selection was restricted to a company with exactly one
historical outbound message and no associated inbound message; **12** such candidates were
available. The selected company is referenced as `ACC-SAME-01`.

The no-evidence candidate is referenced as `ACC-NO-EVIDENCE-01`; it had no identified
outbound or associated inbound history.

### Local privacy preflight

Before external transmission, the actual service was invoked with a local fake chat that
captured the exact provider payload and then threw. No external request was made by this
preflight.

| Preflight result | Value |
|---|---|
| Local fake calls | 1 |
| External calls | 0 |
| Message count | 1 |
| Sanitized body length | 364 characters |
| Payload SHA-256 | `afcccb4459edc4a01d0ac7db512fd84409b2a0d1f52cfc029e4e9ba6868c472b` |
| Residual PII | **false** |
| Confidential/signature marker | **false** |
| Preflight gate | **passed** |

The local sanitized payload contained no email address, URL, phone number, known company
identity, legal entity, signature or forwarded-message marker. The preflight returned
`INVALID` only because the local fake chat intentionally threw; it did not persist a cache
row.

### Live classification

Exactly **one** DeepSeek Flash request was made, with no retry. The service returned:

| Field | Result |
|---|---|
| Decision | **SAME_SUBJECT** |
| Skip recommendation | **true** |
| Requires other safeguards | false |
| Opt-out detected | false |
| Semantic evaluated | true |
| Evidence assessments | 1 |
| Body-grounded evidence present | true |
| Model | `deepseek-flash` |
| Prompt version | `previous-contact-semantic-v1` |
| Contract version | `message-assessments-v1` |
| Provider calls | **1** |
| Prompt tokens | 906 |
| Completion tokens | 87 |
| Off-peak cost | **$0.000188** |
| Peak-rate guard | **$0.000376** |

The result was persisted in PostgreSQL as **one** assessment row with decision
`SAME_SUBJECT`, skip `true`, requires-other-safeguards `false`, opt-out `false`, and the
correct model/prompt/contract versions.

### Cache reuse

The same assessment was invoked again with unchanged inputs:

- Cache hit: **true**
- Decision identical: **true**
- Fingerprint identical: **true**
- Additional provider requests: **0** (provider-call count remained 1)
- Assessment rows: **1**
- Duplicate record: **none**

### No-evidence path

`ACC-NO-EVIDENCE-01` returned:

- Decision: **NO_EVIDENCE**
- Skip recommendation: **false**
- Requires other safeguards: **true**
- Semantic evaluated: **false**
- Provider requests: **0 additional** (total remained 1)
- Assessment rows: **0**

`NO_EVIDENCE` was therefore not treated as unconditional sending authorization.

### Application health and mailbox preservation

- Existing API at `http://127.0.0.1:4000/health` returned HTTP **200** with `{"status":"ok"}`.
- An attempted second API startup was correctly refused with `EADDRINUSE`; the existing API
  was already healthy, so no restart was required.
- Mailbox state remained `IDLE`, `lastAttemptAt = 2026-11-28T18:26:22.799Z`,
  `lastSuccessAt = 2026-11-28T18:26:23.555Z`, `lastRunImported = 0`.
- No mailbox synchronization occurred.

### Canonical verification command

```text
node tmp-sdr-01111-verify.mjs
```

This was a temporary read-only verifier; it was removed after execution. Actual result:
**exit code 0**.

It revalidated:

- Migration ledger 18/18.
- Exactly one persisted assessment with the required decision/flags/versions.
- Cache hit, one provider request and no duplicate.
- `NO_EVIDENCE` with no provider request and no row.
- Backup and pre/post data hashes.
- Preflight payload hash and absence of email/URL/phone/signature/confidential markers.
- Existing counts and mailbox state.
- API health.

### Remaining SDR-012 integration requirements

1. **Authoritative communication-history freshness:** run the documented synchronous
   `rebuildAll()` after the planned fresh mailbox sync, and perform the final per-candidate
   authoritative address/thread query immediately before eligibility/sending. The semantic
   cache is not a freshness mechanism.
2. **Opt-out enforcement and suppression:** SDR-012 must retain the deterministic opt-out
   gate and a persistent suppression mechanism. Semantic `SAME`/`SIMILAR`/`UNCERTAIN`/
   `INVALID` skip; opt-out always blocks; semantic classification cannot override it.
3. **History coverage limitations:** treat one synchronized mailbox, unresolved inbound and
   unsynchronized periods as incomplete coverage. `NO_EVIDENCE` is not proof of no prior
   contact and cannot be the sole eligibility basis.
4. **Final first-contact eligibility:** combine authoritative history, opt-out/suppression,
   semantic decision, sender/domain safeguards, duplicate prevention and the final send
   policy. `DIFFERENT`/`NO_EVIDENCE` require those other safeguards.
5. **Local outbound-message persistence:** persist the eventual local send/outbound record
   so future communication-history and semantic assessments see it; SMTP-only sends are
   currently outside the mailbox history.
6. Keep semantic processing explicitly invoked; do not add automatic activation, scheduler
   hooks or mailbox-sync-triggered classification.

### Changed files for this stage

```text
M  docs/tasks/README.md
M  docs/tasks/SDR-011-mailbox-synchronization.md
```

No application source, test, migration-file, dependency or frontend file changed in this
stage. The migration was applied to the local database; the backup and acceptance evidence
are external. Temporary acceptance/verification scripts were removed. No commit or push was
made.

### Remaining limitations

- One live company and one provider request were verified; this is acceptance evidence, not
  production-scale accuracy.
- The live opt-out path was not exercised on a real opted-out company; deterministic opt-out
  behavior remains covered by synthetic tests.
- The API was already running; no restart was performed. Startup health was verified on the
  existing process.
- No full regression suite was run, per the task restriction.
- The cache and semantic service remain explicitly invoked; semantic processing is not
  automatically activated.

### Final status

`READY_FOR_HUMAN_REVIEW` — migration applied, backup and preservation verified, one live
SAME_SUBJECT assessment persisted, cache reuse confirmed with no additional provider
request, NO_EVIDENCE confirmed without provider authorization, API health and mailbox
preservation verified, and SDR-012 integration requirements documented. No sending, mailbox
sync, queue change, Stage change or commit occurred.

## 20. Human acceptance and closure (SDR-011, 2026-11-29)

### Task status

`SDR-011` — **DONE / HUMAN_APPROVED**.

Registered sub-tasks reviewed and closed with the parent:

- `SDR-011.6` — Permanent Communication History.
- `SDR-011.7` — Live Communication History Activation.
- `SDR-011.10` — Autonomous Semantic Previous-Contact Classification.
- `SDR-011.11` — Final Semantic Service Acceptance.

### Owner acceptance

The owner accepted SDR-011.11 and authorized closure of SDR-011, including the final
repository commit and push. The accepted implementation covers mailbox synchronization,
permanent communication history, the semantic previous-contact service and its PostgreSQL
cache, and the associated API/web UI and focused tests.

### Final accepted live evidence

- Target database: PostgreSQL 17.11 / `sdr_assistant` / `sdr`, container `sdr-assistant-db`,
  port 5433.
- Protected pre-migration backup completed outside the repository.
- One pending migration applied:
  `20261128224500_add_communication_semantic_assessments`; migration ledger 18/18.
- Existing table counts preserved: messages 108, recipients 71, qualification results 154,
  accounts 2, researches 4, communication-history index 91.
- Privacy preflight passed with no residual PII, confidential markers or signatures.
- One authorized DeepSeek Flash request returned `SAME_SUBJECT` with body-grounded evidence,
  `skipRecommendation: true`, and the correct model/prompt/contract versions.
- The assessment persisted once; a second unchanged invocation was a cache hit with no
  additional provider request and no duplicate row.
- A company without identified previous communication returned `NO_EVIDENCE`, no provider
  request and no unconditional sending authorization.
- Cost: $0.000188 off-peak; peak-rate guard $0.000376.
- API health returned HTTP 200 / `{"status":"ok"}`.
- Mailbox remained `IDLE` with unchanged timestamps and no import.
- Full acceptance evidence remains outside the repository under the protected
  `sdr-01111-semantic-acceptance-20261128` backup directory.

### Final repository action

The owner authorized staging only the SDR-011 change set, a focused staged-diff and
sensitive-data inspection, and:

```text
feat: add mailbox synchronization and semantic communication history
```

The commit hash and push result are recorded in the completion report; a committed file
cannot contain its own commit hash.

### Remaining SDR-012 integration requirements

The requirements in §19 remain binding for SDR-012:

1. Authoritative communication-history freshness.
2. Opt-out enforcement and suppression.
3. History coverage limitations.
4. Final first-contact eligibility checks.
5. Local outbound-message persistence.
6. Explicit semantic processing activation; no automatic scheduler/sync trigger.

Known limitations in §19 also remain: one synchronized mailbox, incomplete historical
coverage, `NO_EVIDENCE` is not proof of no prior contact, opt-out detection is phrase-based,
unknown personal names may survive sanitization, and the live semantic acceptance covered one
company. SDR-012 is not started.

### Final status

`DONE / HUMAN_APPROVED` — SDR-011.11 was accepted, the final live evidence was recorded, the
SDR-011 change set was reviewed and committed, and the commit was pushed. SDR-012 remains
unstarted.
