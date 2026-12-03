# SDR-014 — Module structure and dependency cleanup

## 1. Task ID and status

`SDR-014` — `DONE / HUMAN_APPROVED` (2026-12-03).

Bounded cleanup of the current module structure. No new module, no new functionality,
no database change, no architecture tooling.

## 2. Objective

The owner replaced the earlier, over-formalized architecture-governance proposal with ten
mandatory rules in `AGENTS.md` and instructed: record the rules, fix the current
structure and dependencies, and move on. This task does exactly that:

1. Record the ten rules in `AGENTS.md` as the binding policy.
2. Remove the separate architecture-governance artifacts (the architecture document, the
   governance task record and the enforcement proposal).
3. Move auxiliary components into the module that owns them.
4. Move shared infrastructure out of business modules.
5. Remove the existing circular module dependencies.
6. Keep the build and all active tests green with no behavior change.

## 3. Authorized scope and paths

- `AGENTS.md` — replace the previous module-architecture section with the ten rules
  exactly as approved by the owner.
- `docs/tasks/**` — this task record and the registry.
- `apps/api/src/modules/lead-qualification/**` — internal contact-discovery components.
- `apps/api/src/modules/platform/**` — shared crypto and mail infrastructure.
- `apps/api/src/modules/first-contact/**` — recipient selection.
- Import updates in `email-accounts`, `mailbox-sync`, `outreach-email`,
  `communication-history`, `research-communication` and `apps/api/src/scripts`.
- `apps/api/test/**` — import paths only.

## 4. Explicit exclusions

- No new top-level module, no new business capability, no new abstraction framework.
- No Research V2 functionality; the research module remains a stub.
- No database schema, migration or data change.
- No change to sending, eligibility, synchronization or qualification behavior.
- No architecture checker, no dependency-cruiser, no ESLint boundary rules.
- No `app.module.ts` wiring change: the Stage 05 automation module stays unregistered,
  exactly as it was.
- No paid provider call, no deployment, no commit.

## 5. Acceptance criteria

1. `AGENTS.md` contains the ten approved module-structure rules as binding policy and no
   longer points to a separate architecture document.
2. The separate architecture-governance artifacts are removed.
3. `modules/` contains only independent application modules; the contact-discovery
   extractor, pipeline, runtime and automation live inside `lead-qualification`.
4. Shared credential encryption, content cipher and mail-destination resolution live in
   `platform`, not in business modules.
5. Neither of the two existing module cycles remains.
6. The API build and the active test suite pass with no behavior change.

## 6. Proof command

```text
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api
```

## 7. Verification result

Executed on 2026-12-03:

- `npm run build --workspace @sdr-assistant/api` — **exit 0**. Prisma Client generated
  (7.10.1); `tsc -p tsconfig.json` clean.
- `npm test --workspace @sdr-assistant/api` — **exit 0**. **56 test files passed, 1
  skipped (57); 560 tests passed, 7 skipped (567).**

What the verification establishes: the moves and import rewrites did not change
compilation or any active module's behavior; the tests that cover contact discovery,
mailbox synchronization, first contact, communication history and email accounts all
still pass. The pipeline module remains unregistered, so the automated Stage 05 runtime
is not activated by the move.

## 8. Changed files

Removed (owner decision — no separate architecture project):

- `docs/system/architecture.md`
- `docs/tasks/SDR-014-module-architecture-governance.md`

Added:

- `docs/tasks/SDR-014-module-structure-and-dependency-cleanup.md`

Modified:

- `AGENTS.md` — the ten rules replace the previous module-architecture section.
- `docs/tasks/README.md` — SDR-014 row now points to this record.
- Import paths in `email-accounts`, `mailbox-sync`, `outreach-email`,
  `communication-history`, `first-contact`, `research-communication`,
  `apps/api/src/scripts/first-contact-demo-seed.ts`,
  `apps/api/src/scripts/first-contact-dry-run.ts` and nine test files.

Moved:

- `apps/api/src/modules/contact-discovery/{contact-discovery.extractor,contact-discovery.types}.ts`
  and all seven files of `contact-discovery-pipeline/` →
  `apps/api/src/modules/lead-qualification/contact-discovery/`.
- `email-accounts/credential-encryption.ts` and
  `mailbox-sync/mailbox-content-cipher.ts` → `platform/crypto/`.
- `email-accounts/mail-destination.ts` → `platform/mail/`.
- `research-communication/research-recipient-selection.ts` →
  `first-contact/first-contact.recipient-selection.ts`.

No `app.module.ts`, controller, database or frontend change.

## 9. Scope compliance

- The cleanup follows the owner's ten rules; no additional architecture document or
  checker was introduced.
- The moved code is unchanged apart from import paths.
- The Stage 05 automation module was moved into its owning module but deliberately left
  unregistered, preserving the previous runtime behavior. Registering it is a separate
  product decision.
- No business logic was altered; no test assertions were changed.
- No commit or push.

## 10. Remaining coupling and limitations

The two cycles are gone. These cross-module imports remain and are one-way:

1. `research-communication` imports five private files from `first-contact`
   (`guard`, `demo`, `email`, `profile`, `types`). It is a one-way dependency now; a
   public interface would be the next step if that coupling grows.
2. `first-contact` imports private files from `communication-history` (6),
   `mailbox-sync` (7), `outreach-email` (9) and `email-accounts` (6). Several of these
   are already exported services or provider tokens; the rest are implementation files.
3. No module declares an `index.ts` or contract file. The NestJS `exports` arrays remain
   the only explicit public interface.
4. `ContactDiscoveryModule` is still not registered in `AppModule`; the Stage 05
   automation remains dead code until that product decision is made.
5. The test folders `test/contact-discovery` and `test/contact-discovery-pipeline` keep
   their old names even though the modules moved; this is cosmetic.
6. `docs/system/research.md` still describes the archived research implementation
   (noted already in SDR-013).
7. No commit; all changes are in the working tree for review.

## 11. Execution notes

- `contact-discovery` (extractor/types) and `contact-discovery-pipeline` were auxiliary
  components of the qualification capability, not independent application modules. They
  now live under `lead-qualification/contact-discovery/`; their relative imports were
  rewritten accordingly.
- The content cipher depended on `credential-encryption` from `email-accounts`, so both
  moved to `platform/crypto/`. `mail-destination` moved to `platform/mail/`. This removes
  the shared infrastructure from business modules and breaks the
  `communication-history` ↔ `mailbox-sync` cycle.
- `research-recipient-selection` moved into `first-contact`, which owns recipient
  eligibility for outreach. This removes the `first-contact` ↔ `research-communication`
  cycle; `research-communication` now depends on `first-contact` in one direction only.
- The registry reuses `SDR-014`: the owner rejected the governance project, and the slot
  is reused for the cleanup that replaced it.

## 12. Closure (2026-12-03)

The owner approved the task as `DONE / HUMAN_APPROVED` and required five closing actions,
all completed:

1. The remaining private cross-module imports are registered as technical debt in
   [technical-debt.md](../technical-debt.md) (TD-1.1–TD-1.9). They are not fixed here.
2. [research.md](../system/research.md) now states at the top that it describes the
   archived implementation in `apps/api/archive/research_old_copy`, not the active
   research module.
3. The new module-structure rules were checked against the rest of `AGENTS.md`: they do
   not contradict the authority, scope-control, research-freeze or frontend provisions.
   One unrelated stale description remains: the *Start here* and *Documentation
   authorities* sections still call `docs/system/research.md` the "actual research
   implementation". That wording predates the archive and needs a separate approved
   correction; it is not changed here.
4. The task registry records `SDR-014` as `DONE / HUMAN_APPROVED`.
5. The changes are committed and pushed.

The Stage 05 automation module remains unregistered; no behavior changed.
