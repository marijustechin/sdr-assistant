# SDR-019 — Communication completion

**Status:** `DONE / HUMAN_APPROVED`

## 1. Objective

**Objective:** Complete the existing Communication module with the approved
repeat-contact rule and autonomous reply processing, without changing Research
V2, Contact Discovery V3.1 or the working sending engine.

The human owner approved the direction on 2026-12-12 with these clarifications:

- same company + same product = never send again, regardless of research,
  country or email address;
- same company + different product = send, unless suppression, opt-out or an
  unresolved delivery attempt blocks it;
- product identity uses the existing `Research.productId`; the existing semantic
  subject assessment remains the fallback only when product identity is unknown;
- reply processing runs automatically after every mailbox synchronization, for
  both automatic and manual syncs; no additional scheduler is created;
- replies are linked programmatically only through reliable thread data; no
  LLM-based linking is introduced;
- DeepSeek Flash interprets linked replies and stores a category plus English
  summary; no automatic replies are sent;
- opt-out is registered through the existing suppression mechanism, at the
  sender address, or at company-domain level only when the reply explicitly asks
  the whole company to stop.

## 2. Authorized scope

- `apps/api/prisma/schema.prisma` and one additive migration.
- `apps/api/src/modules/first-contact/**` — product-aware eligibility only; the
  sending engine, scheduler, leases, Sent copy and composition freeze are not
  redesigned.
- `apps/api/src/modules/communication-history/**` — reply classifier, reply
  matching/persistence and automatic processing after mailbox sync.
- `apps/api/src/modules/mailbox-sync/**` — one post-sync call to the reply
  processor; no new scheduler.
- `apps/api/src/modules/research-communication/**` only if the reply view needs
  a public API surface (the preferred minimal path is the existing
  first-contact state).
- `apps/api/test/**` — focused API tests.
- `apps/web/_pages/research/**`, `apps/web/entities/research/**`,
  `apps/web/features/track-research/**`, `apps/web/e2e/**` — reply summary,
  reply list and counts in the existing Communication tab.
- No new top-level module and no new abstraction beyond one reply persistence
  boundary and one reply classifier.

## 3. Explicit exclusions

- Research V2, Contact Discovery V3.1, research prompts and stages.
- Rewriting the first-contact sending engine or the Sent-folder APPEND.
- Automatic outgoing emails, automatic follow-ups, negotiation agents.
- Daily limits, working hours, weekday calendars.
- Bounce processing and alternative-contact failover.
- A separate mail client or CRM.
- Production publication.
- Real email sends, paid LLM calls on real mailbox data and live database
  migration without separate human authorization.

## 4. Required behaviour

### 4.1 Product-aware repeat contact

1. For each prepared recipient, load prior `SENT`/`UNCERTAIN` attempts for the
   same company (exact address or company domain) and their
   `execution.research.productId`.
2. If any prior product equals the current research's product, the recipient is
   `SKIPPED` / `PREVIOUSLY_CONTACTED` with decision `SAME_PRODUCT`. Suppression
   and opt-out remain checked first.
3. If prior products exist but none equals the current product, the recipient is
   eligible with decision `DIFFERENT_PRODUCT`, unless suppression, opt-out,
   incomplete opt-out evidence or an unresolved attempt blocks it.
4. If no prior product is known, the existing semantic subject assessment remains
   unchanged.
5. A missing product identity is never guessed from a research id, subject or
   filename.

### 4.2 Reply processing

1. After every successful mailbox sync (automatic or manual), link new inbound
   messages to `ResearchFirstContactSend` rows.
2. Linking is deterministic:
   - `inReplyTo`, any `references` value or `threadKey` must equal the send's
     RFC Message-ID;
   - the sender must be the send's recipient address, the same company domain,
     or a known alternative address of that recipient;
   - an ambiguous match is not linked.
3. Unlinked messages never reach the LLM.
4. Successfully assessed messages are never sent to the LLM again.
5. One linked message has one `CommunicationReply` row, unique by message id.
6. DeepSeek Flash returns strict JSON with:
   - `category`: `INTERESTED`, `QUESTION`, `NEGATIVE`, `AUTO_REPLY`, `OPT_OUT`
     or `OTHER`;
   - a short English `summary`;
   - `optOutRequested` and `optOutScope` (`EMAIL` or `DOMAIN`).
7. An opt-out creates an `OPT_OUT` suppression entry: the exact sender address
   by default, the non-public company domain only when the reply explicitly asks
   the whole company to stop. A deterministic multilingual opt-out check runs on
   the cleaned reply text and takes precedence over the LLM category.
8. LLM failure stores a safe failure code and a bounded retry count; it never
   creates a guessed category or an opt-out. A failed reply remains visible.
9. No automatic reply is sent and no follow-up is created.

### 4.3 Sent folder

The existing APPEND implementation stays unchanged. One authorized real
end-to-end send to an owner-controlled recipient must verify the received
message, the Sent copy and the Message-ID. The APPEND-failure/no-retry path is
proven by the existing automated test, not by polluting the real mailbox.

## 5. Acceptance criteria

1. The five approved repeat-contact cases pass:
   - same company / same product / same email -> no;
   - same company / same product / different email -> no;
   - same company / different product / same email -> yes;
   - same company / different product / different email -> yes;
   - new company / same product / new email -> yes.
2. Suppression, opt-out and unresolved attempts override the different-product
   allow.
3. Existing semantic fallback is unchanged for unknown product identity.
4. The current Latvia queue dry-run blocks the known same-product recipients
   and leaves the rest untouched; the exact count is
   diagnostic, not a hardcoded rule.
5. Deterministic reply matching links direct-header replies, rejects unrelated
   messages and leaves ambiguous matches unlinked.
6. Reply categories, English summaries and opt-out suppression are persisted;
   assessed messages are not reprocessed; unrelated messages never call the LLM.
7. Communication UI shows prepared, sent, pending, failed, replied and interested
   counts plus the reply list with category and summary.
8. Existing sending, queue, suppression, mailbox sync and Sent-copy tests remain
   green.
9. One canonical proof command passes.

## 6. Proof command

```powershell
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && npm run verify:web && npm run e2e:web
```

The full existing API, Web and Playwright gates are mandatory because this task
changes rendered Communication behaviour. New focused tests are part of the
normal API and web test suites. The proof uses fakes for SMTP, IMAP and the LLM;
it does not send email, call paid providers or apply the migration.

## 7. Verification result

Executed on 2026-12-12 with the canonical command in §6. **Whole command exit
code: 0.**

- API build — **PASS**: `prisma generate` 7.10.1 and `tsc` exited 0.
- API tests — **PASS**: **60 files / 554 tests**, 0 failed, 0 skipped.
- Web `verify:web` — **PASS**: typecheck, lint, **36 files / 287 tests**, and
  Prettier format check.
- Playwright `e2e:web` — **PASS**: **82 tests passed, 0 failed, 0 skipped**
  (2.8 minutes), including the new rendered reply summary/list scenario.
- Whole compound command — **exit code 0**.

New focused coverage:

- `test/first-contact.product-rule.test.ts`: the five approved repeat-contact
  cases, same-product precedence, different-product allow, opt-out /
  unverifiable-history precedence and the unknown-product fallback.
- `test/first-contact.preflight.test.ts`: known product identity overrides
  subject similarity; same-product recipients skip the semantic call.
- `test/communication-reply.match.test.ts`: direct header, References,
  alternative address, same-domain colleague, unrelated sender, header-less
  message and ambiguous multi-send rejection.
- `test/communication-reply.classifier.test.ts`: strict JSON, category/opt-out
  consistency, summary privacy, grounded evidence and provider failure.
- `test/communication-reply.service.test.ts`: assessed result persistence,
  exact-address and domain opt-out, deterministic opt-out on provider failure,
  non-opt-out retry and linking-failure isolation.
- `test/communication-reply.store.test.ts`: one pending row for a reliable
  match and no row for an unrelated or header-less message.
- `test/communication-reply.migration.test.ts`: additive migration, enum values,
  constraints and Prisma-model sync.
- `test/mailbox-sync.import.test.ts`: reply processing is invoked after a
  successful sync and its failure does not fail the import.
- `test/communication-semantic.sanitize.test.ts`: reply cleaning preserves an
  explicit opt-out, drops the quoted original and does not mistake a short
  "thanks" reply for a signature.
- `features/track-research/ui/research-replies.test.tsx` and the Playwright
  scenario: counts, categories, summaries, empty state and retryable failure.

What the proof establishes: the implementation compiles, the existing API and
web suites remain green, the product rule and automatic reply pipeline are
covered with deterministic fakes, and the rendered Communication tab shows the
new summary and reply list. It does **not** establish a live send, a live LLM
run on real mailbox data, a live Sent-folder append or a deployed migration.

## 8. Implementation notes

- Product identity is read from prior `SENT`/`UNCERTAIN` attempts joined to
  `Research.productId`. Same product wins over subject similarity; a known
  different product allows the send unless suppression, opt-out, incomplete
  evidence or an unresolved attempt blocks it. Unknown product identity keeps
  the existing semantic fallback.
- `CommunicationReply` stores one row per linked inbound message, unique by
  message id. Linking is programmatic through `In-Reply-To`, `References`,
  `threadKey` and a sender-identity check; ambiguous or header-less messages
  are never attached.
- Mailbox synchronization calls the reply processor after every successful run,
  for both automatic and manual syncs. There is no additional scheduler.
- DeepSeek Flash returns a strict JSON category, English summary and
  email/domain opt-out scope. A deterministic multilingual opt-out check runs
  before the model and is never lost to a provider failure.
- Opt-out uses the existing suppression table: exact sender address by default,
  a non-public company domain only for an explicit whole-company request.
- The Communication tab reads replies from the existing first-contact state, so
  the existing polling refreshes the reply view without a second scheduler or a
  separate mailbox client.

## 9. Practical validation — 2026-12-14

Authorized by the owner for local DEV only. No email was sent, no campaign was
activated and nothing was published to production.

### 9.1 Backup and migration

- A verified PostgreSQL backup was created before any change; the backup
  location and checksum are intentionally not recorded in the repository.
- Migration `20261212214500_add_communication_replies` applied with
  `prisma migrate deploy`. All 22 migrations are applied.
- Pre/post counts unchanged: 9 researches, 203 recipients, 72 sends, 193
  messages (34 inbound), 1 suppression. `communication_replies` was created
  empty; both new `FirstContactDecision` values exist.

### 9.2 Product rule on the Latvia queue (no sending)

Read-only check through the real `FirstContactHistoryAdapter` and
`comparePriorProducts`, research `cmxg6qs4p0000sgsw57fqdnw1`:

- queue size **53**;
- **12 SAME_PRODUCT** (recipient names withheld from the repository);
- **0 DIFFERENT_PRODUCT**;
- **41 UNKNOWN** (existing semantic fallback).

Those 12 are deterministic `SKIPPED` / `PREVIOUSLY_CONTACTED` at preflight;
the remaining 41 have no known product match and remain in the queue.

### 9.3 Reply processing

The existing mailbox sync ran on startup and again twice on demand. It imported
0 new messages; linking and interpretation covered the existing campaign
replies:

- **9 linked** inbound messages, **9 distinct** message ids (no duplicates);
- the earlier diagnostic found 11 header candidates; the real sender-identity
  check rejected **2** with `sender_mismatch`, leaving **9** links;
- **9 assessed**: **6 INTERESTED**, **2 QUESTION**, **1 NEGATIVE**, **0
  OPT_OUT**;
- **0 opt-out suppressions** were created; the only suppression remains the
  pre-existing `DOMAIN / MANUAL` entry;
- one reply returned `INVALID_JSON` on the first two
  attempts and succeeded on the third sync; a direct diagnostic call returned
  valid JSON, so this was a transient provider response, not a code defect;
- no active first-contact execution exists.

### 9.4 Idempotency and no reprocessing

After the second sync the row count stayed at 9. The seven already assessed
rows kept their original `processedAt` timestamps; only the failed row was
retried. After the third sync all 9 rows were `ASSESSED`, with 9 distinct
message ids. This confirms that a repeated mailbox check neither duplicates
rows nor sends successfully assessed messages to the LLM again.

### 9.5 Quoted opt-out instruction

- All 9 reply bodies contain opt-out vocabulary because they quote the original
  campaign footer.
- The reply-specific sanitizer and deterministic opt-out check detected **0**
  opt-outs in those 9 messages.
- A synthetic reply quoting the Latvian footer under an `On … wrote:` block was
  cleaned: the quoted footer was absent from the model text and the
  deterministic check returned `false`.
- Suppression count remained 1 `DOMAIN / MANUAL`; the quoted instruction did not
  create a suppression.

### 9.6 Running application

- API: `http://127.0.0.1:4000` — health `ok`, mailbox sync `IDLE`, Sent/Inbox
  initial sync complete (87 Sent / 34 Inbox messages).
- Web: `http://127.0.0.1:3000` — research pages render; the LT research
  Communication tab shows 8 linked replies for that research (5 interested,
  2 questions, 1 negative); the Latvia research shows 53 prepared, 0 sent, 0
  replies and only `COMMUNICATION_NOT_CONFIGURED` as the readiness blocker.
- No first-contact execution, no email send and no campaign activation occurred.

### 9.7 Real end-to-end check

The real end-to-end Sent-folder check was subsequently authorized and
completed on 2026-12-14; it exercised the real first-contact send path, not the
test email mechanism. See §13.

## 10. Remaining limitations or blockers

- The migration is applied to local DEV only; production deployment requires
  separate authorization.
- The real end-to-end Sent-folder check was subsequently authorized and
  completed (see §13); any new real sending still requires separate Marijus
  authorization.
- Reply matching deliberately uses thread headers only. A reply that strips
  threading headers remains unlinked; this is a conservative v1 limitation.
- Company identity for the product rule uses the existing address/domain
  evidence. A same company contacted through a completely unrelated domain may
  not be detected without a separate identity mechanism.
- Bounce handling and alternative-contact failover remain out of scope.

## 11. UI correction cycle — DEF-01 / DEF-02 (2026-12-14)

The owner kept SDR-019 at `READY_FOR_HUMAN_REVIEW` and requested two
interface corrections; no sending or interpretation logic was changed.

### 11.1 DEF-01 — Researches page

- Added a compact cross-research Communication card with **Emails sent**,
  **Replied companies** and **Interested companies**, plus **Check all
  mailboxes**.
- The action starts the existing manual mailbox synchronization for every
  enabled account and polls the overview until the runs finish. Reply
  interpretation stays inside the existing mailbox sync; no scheduler was
  added.
- The card shows the last successful check time. When mailboxes were checked at
  different times, or one has never been checked, it says so and lists each
  enabled account's last success separately instead of showing one misleading
  timestamp.
- Each research row now shows `Sent`, `Replied`, `Interested`, or
  `Communication not started`. Existing filters, sorting and research
  information are preserved. The metrics are computed for all researches,
  including historical ones.

Current DEV values rendered by the page: **72 emails sent**, **9 replied
companies**, **6 interested companies** across 9 researches (48 sent / 8 replied
/ 5 interested for the Lithuanian campaign; 21 / 1 / 1 for the earlier Latvian
campaign; 3 / 0 / 0 for the controlled demonstration; the remaining researches
show `Communication not started`).

### 11.2 DEF-02 — Research → Communication

- Reordered the Communication tab to **Communication overview → Replies →
  First contact → Recipient queue**.
- The overview shows prepared recipients, sent, not sent yet, failed,
  delivery-unknown, replied companies and interested.
- Added **Check mailbox now** for the research's assigned account. It uses the
  existing manual mailbox sync and refreshes the research communication state
  when the run completes. The same sync links replies for every research that
  uses that account.
- Technical readiness details (SMTP verification, history coverage, mailbox
  hints) are collapsed for a research with an execution; active blocking
  conditions remain outside the collapsed section. Before a first execution
  the details stay open because they are the setup path.
- The existing queue card is now titled **Recipient queue** instead of
  **Communication**.

### 11.3 Backend additions

- `GET /communication/overview`: read-only aggregate of per-research and global
  sent/replied/interested metrics plus enabled-mailbox check state.
- `POST /communication/check-mailboxes`: starts the existing manual sync for
  every enabled account through `MailboxSyncService.requestManualSyncAll()`.
- `MailboxSyncService` now performs reply linking/interpretation before marking
  the account synchronization complete, so the UI's "checking" state covers the
  reply work as well. The processor still catches its own errors; a reply
  failure never fails the mailbox import.

### 11.4 Verification

Canonical command:

```powershell
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && npm run verify:web && npm run e2e:web
```

Result: **exit code 0** — API **61 files / 558 tests**, web **37 files / 289
tests**, Playwright **85/85** (3.5 minutes). The new rendered scenarios cover
the cross-research summary, per-row metrics, check-all completion and the
research-level **Check mailbox now** action.

The real DEV application was checked after the changes: the Researches page
renders 72 / 9 / 6 and the per-research lines; the Lithuanian research
Communication tab order is Communication overview → Replies → First contact →
Recipient queue; its readiness details are collapsed. **Check all mailboxes**
was also exercised against the real DEV API; the mailbox completed with 0 new
messages, and reply rows stayed at 9 (9 assessed, 0 duplicates), suppression
stayed at the single manual entry, and no first-contact execution was active.
No email was sent and SDR-019 remains `READY_FOR_HUMAN_REVIEW`.

## 12. Semantic dry-run — 53 Latvia recipients (2026-12-14)

The owner authorized the existing semantic previous-contact mechanism to run
against real data for the newest Latvia research. The run used the existing
DeepSeek Flash classifier and the existing sanitization/validation path; the
cache store was wrapped read-only, so no assessment cache or recipient row was
written. No execution was created and no email was sent.

### 12.1 Result

The 53 recipients divide exactly into:

| Result | Count |
| --- | --- |
| Program-registered same-product prior contact (`SMTP_SEND`, 2026-12-01) | **12** |
| Imported IMAP Sent prior contact (2026-10-08; one company additionally 2026-10-12) | **17** |
| No previous outbound or inbound evidence | **24** |
| Previous different product | **0** |
| **Total** | **53** |

The 12 program contacts are deterministically skipped as `SAME_PRODUCT` /
`PREVIOUSLY_CONTACTED`. The 17 imported-history contacts were all evaluated
by the semantic path and all end in `SKIPPED` / `PREVIOUSLY_CONTACTED`; 16
were `SAME_SUBJECT` on the first pass. One imported-history contact returned
`INVALID / PRIVACY_FAILURE` on the first pass (fail-closed), then
`SAME_SUBJECT` on a single authorized retry. The 24 recipients without
previous contact remain `ELIGIBLE` / `NO_EVIDENCE` at the history level; the
actual execution/preflight was not started.

The run made **18 DeepSeek Flash calls**: 17 first-pass company assessments
plus one retry. The classifier received the current product name
(`Thermo Abachi Cladding`), its description, the market, the configured
current offer subject/body, and all prior outbound messages for each company
(18 imported messages in total: 17 from 2026-10-08 and one follow-up from
2026-10-12). There was no date filter that would limit the assessment to
October 8 only.

The individual company names are withheld from the repository; only the
counts and categories above are recorded.

### 12.2 Known limitations confirmed by the dry-run

- The deterministic `getPriorProducts` product rule still sees only
  program-registered `ResearchFirstContactSend` records. The 17 imported
  contacts rely on the semantic previous-contact path; in this run that path
  skipped all 17, but it is an LLM-based fallback rather than the product-ID
  rule.
- The 53-recipient set contains **no previous different-product contact**, so
  the `DIFFERENT_SUBJECT`/`DIFFERENT_PRODUCT` path was not empirically
  exercised. The 24 no-contact recipients remain eligible and no overblocking
  was observed.
- One imported-history company's first semantic response was rejected by the privacy validator.
  The mechanism fails closed (skip); a retry succeeded. Per the owner's
  decision, no semantic or company-specific code correction was made.
- The dry-run did not run the full preflight, mailbox synchronization,
  policy-gated send or execution. The current readiness for the Latvia
  research reports no blocking reasons, initial email configured, policy
  configured and complete coverage, with 53 recipients `PREPARED` and no
  execution.

The owner accepted these results. No semantic, product-identity or history
implementation was changed.

## 13. Controlled end-to-end test — completed (2026-12-14)

The requested test is one real first-contact message to an
owner-controlled address, followed by a reply and an opt-out. The existing
first-contact mechanism is to be used; no new test module, no new
communication pipeline and no change to a real research recipient queue.

### 13.1 Recipient confirmation and prepared setup

- The prior isolated demonstration research `demo-first-contact-sdr0128` is
  completed (`SENT: 3`) and its SDR-012.8 record explicitly preserves it
  without re-seeding or reset. It cannot be reused for a new first send.
- The owner confirmed the controlled recipient and
  authorized a new isolated demonstration setup using the existing
  first-contact data model; no code change was made.
- Prepared research: `demo-first-contact-sdr019-e2e` (product
  `demo-product-sdr0128`, published run `demo-run-sdr019-e2e`, result
  `demo-result-sdr019-e2e`). It has exactly **one** recipient with status
  `PREPARED` and no execution or send.
- `FIRST_CONTACT_DEMO_RESEARCH_ID` now points to the new isolated research.
  The existing allowlist was not changed; the old demonstration research and
  the 53-recipient real Latvia queue were not modified.
- Readiness: `blockingReasons: []`, initial email configured, policy
  configured, SMTP account verified, coverage complete. The real Latvia queue
  remains 53 `PREPARED`; the old demonstration remains `SENT: 3` and
  `COMPLETED`.
- The configured test subject is
  `[TEST] SDR-019 controlled end-to-end — first contact`; the body is an
  explicit test message, and the existing demo policy appends the
  `DEMONSTRATION / TEST EMAIL` footer. No attachments are configured.
- The owner confirmed the final send in the task conversation; the execution
  was started and completed as recorded in 13.2.

### 13.2 Send and Sent-folder verification — completed

- The existing first-contact execution was started with mode `NOW`,
  interval 1 minute and coverage acknowledgement. Execution ID:
  `cmxnabu0v0000tkswxkpwllo4`; it completed with **SENT: 1**, no failure and
  no active execution.
- The delivery attempt is recorded as `SENT` with its Message-ID; the local
  `communication_messages` record is a `SMTP_SEND` message with subject
  `[TEST] SDR-019 controlled end-to-end — first contact`.
- The real Sent folder was checked read-only over IMAP: folder `INBOX.Sent`
  contained **exactly one** message with that Message-ID (UID 88). A mailbox
  synchronization was also run; it imported no duplicate because the
  `SMTP_SEND` record already represented the same Message-ID. The Sent-folder
  state advanced and no duplicate message row was created.
- The owner confirmed receipt in the controlled Gmail inbox and replied twice
  from the address at 2026-12-14 15:15 and 15:16 local time.
- The real 53-recipient Latvia queue remains 53 `PREPARED`; the old
  demonstration remains `SENT: 3` and `COMPLETED`. Only the isolated
  `demo-first-contact-sdr019-e2e` research was sent to.

### 13.3 Reply linking and opt-out — completed

- The existing mailbox synchronization imported **2** new inbound replies
  (`lastRunImported: 2`). Both are linked to the test send
  `cmxnad1yb005atkswjwylvjcw` and research
  `demo-first-contact-sdr019-e2e`.
- First reply (received 2026-12-14 15:15 local, message
  `cmxnato7b0000ugswbmg32th7`): `INTERESTED`, `ASSESSED`, summary
  “Recipient expresses interest in the cladding and requests a price list and
  delivery conditions.”
- Second reply (received 2026-12-14 15:16 local, message
  `cmxnato7b0001ugswsyesyoqk`): `OPT_OUT`, `ASSESSED`, summary
  “Recipient explicitly asks not to receive any more emails.”
- A global suppression was created: scope `EMAIL`, value
  `the owner-controlled test address`, reason `OPT_OUT`, source message
  `cmxnato7b0001ugswsyesyoqk`, created 2026-12-14 15:18 local. The existing
  pre-existing manual domain suppression remains.
- No automatic reply was sent: the test research still has exactly **1**
  first-contact send, and there were **0** active executions after processing.
- The real 53-recipient Latvia queue remains 53 `PREPARED`; the old
  demonstration remains `SENT: 3` and `COMPLETED`. No real research queue,
  campaign, commit or push was changed.

The controlled end-to-end test passed: the First Contact email was sent,
received and stored in the real Sent folder; reply linking and interpretation
worked automatically; and the opt-out registered suppression. The owner
confirmed the UI shows both replies and the new suppression.

At DEF-03 completion the owner requested removal of only the test-created
suppression. The test `EMAIL / OPT_OUT` entry was removed;
the two linked replies, send record and communication history remain. The
existing `DOMAIN / MANUAL` suppression remains.

## 14. DEF-03 — recipient check before sending (2026-12-14)

### 14.1 Implementation

- Added **Check recipients** to the Communication overview. It is separate
  from **Check mailbox now**: it does not synchronize a mailbox, create a
  first-contact execution, send an email or change a recipient decision.
- The check reuses the existing first-contact readiness and the shared
  recipient evaluator extracted from the existing preflight loop. No second
  preflight mechanism was introduced. The evaluator still applies product
  identity, imported history, suppression, opt-out, inbound-only and
  per-recipient policy restrictions; the check only stores its result.
- Check data lives in the separate `research_recipient_checks` and
  `research_recipient_check_items` tables. Migration
  `20261214133736_add_recipient_checks` was applied to local DEV only.
- The overview now shows: Prepared recipients, Previously contacted for this
  product, Other excluded recipients, Eligible recipients, Sent emails,
  Replied companies and Interested companies. Before a check the three
  eligibility values are `—`, never an invented zero.
- The recipient queue shows each recipient's check category and skip reason.
  Already sent/uncertain/sending recipients are shown as not rechecked.
- The check requires current readiness, complete mailbox coverage and no
  active execution. If mail is stale, **Check mailbox now** remains the
  separate action. The result is advisory: a later Start still runs the full
  existing preflight and can skip a recipient on newly arrived suppression,
  opt-out or history.
- The check uses the existing semantic assessment cache. The first Latvia
  check created 17 cached semantic assessments; a second check completed in
  2.6 seconds and did not change those cache rows.
- A conservative input fingerprint covers the research/product/offer, queue,
  suppressions, messages, replies and latest publication. If the data changes,
  the previous result is marked stale, its summary/items are hidden and the
  user is told to run Check recipients again.
- Category mapping: `SAME_PRODUCT` and `SAME_SUBJECT` are counted as
  "Previously contacted for this product". All other skipped outcomes
  (including suppression/opt-out, prior inbound, invalid/unverifiable,
  similar/uncertain and policy/address limits) are "Other excluded".
  `ELIGIBLE` outcomes are "Eligible".

### 14.2 Practical acceptance

Newest Latvia research:

- **53** prepared recipients;
- **29** previously contacted for this product: **12** program-registered
  same-product contacts and **17** imported Sent-history contacts;
- **0** other excluded;
- **24** eligible;
- **0** sent emails for this research;
- no execution was created; the recipient queue remained 53 `PREPARED`.

The latest successful recipient check was stored at 2026-12-14 15:49 local
(13:49 UTC). The check result did not change any recipient status and no mail
was sent.

After the test-only suppression was removed, the prior check became stale
(`stale: true`, summary/items hidden). Re-running Check recipients produced
53 / 29 / 0 / 24 again. Only the pre-existing manual domain suppression
remains; the controlled test's two replies and history were not
removed.

### 14.3 Verification

Canonical command:

```powershell
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api && npm run verify:web && npm run e2e:web
```

Result: **exit code 0** — API **62 files / 561 tests**, web **37 files / 293
tests**, Playwright **86/86** (3.6 minutes). The new rendered scenario checks
the 3-recipient fixture, the eligibility values, the per-recipient queue
result and that no execution was created; API tests cover the shared
evaluator/preflight, controller delegation and the read-only check service.

### 14.4 Known limitations

- Check recipients is a preview only; it cannot authorize a send and its
  result is not a substitute for the execution preflight.
- It does not synchronize mail. If mailbox history is incomplete the check
  fails closed and directs the user to Check mailbox now.
- The deterministic product rule still covers only program-registered sends;
  imported history is assessed by the existing semantic fallback.
- The stale fingerprint is deliberately conservative: any change to the
  global message/reply/suppression set or the research queue/settings/offer
  invalidates the preview until it is run again.
- The migration and practical acceptance were applied to local DEV only;
  production deployment remains separately authorized.

## 15. Closure (2026-12-14)

The owner accepted the DEF-03 practical review result and confirmed that all
planned SDR-019 functional requirements were delivered. SDR-019 is therefore
**DONE / HUMAN_APPROVED**.

This closure adds no functionality, refactoring or architectural change. The
practical controlled E2E results (§13), semantic dry-run and recipient-check
results (§12 and §14), and the known limitations (§10 and §14.4) are preserved
as the task record. Production publication and real campaign activation remain
excluded and separately authorized; the migrations remain local DEV only.
