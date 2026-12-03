# SDR-013 — Research V2 Methodology Approval and Legacy Research Isolation

## 1. Task ID and status

`SDR-013` — `DONE / HUMAN_APPROVED` (2026-12-03).

Documentation and dependency-isolation task. No new research functionality, no paid
provider call, no deployment, no commit.

## 2. Objective

Two deliverables assigned by the product owner:

1. Record the approved Research V2 methodology as `docs/RESEARCH-METHODOLOGY.md` v0.2
   with status `HUMAN_APPROVED`, based on the consolidated v0.1 and three agreed
   additions (target-market criterion, once-per-study category boundary, no contact
   collection during discovery). `POTENTIAL_BUYER` stays outside the current scope.
2. Perform the authorized minimal technical preparation: extract the shared platform
   clients (`llm-chat`, `exa-search`, `firecrawl` and their required types), isolate
   `research_old_copy` outside active compilation while preserving it, fix the active
   module imports, return HTTP 503 from the unimplemented research endpoint, and restore
   a green API build without changing other active modules' functionality.

## 3. Authorized scope and paths

- `docs/RESEARCH-METHODOLOGY.md` — new methodology record.
- `docs/tasks/**` — this task document and the task registry.
- `apps/api/src/modules/platform/**` — extracted shared clients and their types.
- `apps/api/src/modules/research/research.module.ts`,
  `apps/api/src/modules/research/research.service.ts` — stub only.
- `apps/api/src/modules/{communication-history,contact-discovery-pipeline,lead-qualification}/**`
  — import paths and required test dependency only.
- `apps/api/archive/research_old_copy/**` — archived implementation, outside `src`.
- `apps/api/test/llm-chat.test.ts` — platform import path and local test credential.
- `apps/api/test/research.unavailable.test.ts` — focused 503 contract test.
- `.gitignore` — archive run-artifact exclusion.

## 4. Explicit exclusions

- No new Research pipeline, discovery adapter, verifier or adaptive controller.
- No database schema or data change.
- No change to communication-history, contact-discovery or lead-qualification business
  logic; only import paths changed.
- No paid API experiment, live research run, deployment, commit or push.
- No change to the methodology content beyond the three approved additions.

## 5. Acceptance criteria

1. `docs/RESEARCH-METHODOLOGY.md` exists as v0.2, status `HUMAN_APPROVED`, with the three
   agreed additions and `POTENTIAL_BUYER` explicitly out of scope.
2. The shared clients live in `modules/platform`; no active module imports
   `../research/lib/*` or `../research/types.js`.
3. `research_old_copy` is preserved outside `src` and is not compiled.
4. The research endpoint returns HTTP 503 instead of a simulated job.
5. The API build is green and the active test suite passes; no other active module lost
   behavior.

## 6. Proof command

```text
npm run build --workspace @sdr-assistant/api && npm test --workspace @sdr-assistant/api
```

## 7. Verification result

Executed on 2026-12-03:

- `npm run build --workspace @sdr-assistant/api` — exit 0. Prisma Client generated
  (7.10.1), `tsc -p tsconfig.json` clean.
- `npm test --workspace @sdr-assistant/api` — exit 0. **56 test files passed, 1 skipped
  (57); 560 tests passed, 7 skipped (567).**

What the verification establishes: the API compiles as a whole; every active module
(communication-history, contact-discovery-pipeline, lead-qualification, first-contact,
research-communication, research stub) loads and its tests pass; the 503 contract is
covered by a focused test. It does not establish anything about the archived
implementation or about the research methodology, which is explicitly not validated yet.

## 8. Changed files

New:

- `docs/RESEARCH-METHODOLOGY.md`
- `docs/tasks/SDR-013-research-methodology-and-legacy-research-isolation.md`
- `apps/api/src/modules/platform/llm/{llm-chat.ts,llm-config.ts,llm.types.ts}`
- `apps/api/src/modules/platform/search/{exa-search.ts,exa-response.schema.ts}`
- `apps/api/src/modules/platform/scrape/{firecrawl.ts,firecrawl-response.schema.ts}`
- `apps/api/src/modules/platform/http/fetch-with-timeout.ts`
- `apps/api/test/research.unavailable.test.ts`

Modified:

- `docs/tasks/README.md` — registry entry.
- `.gitignore` — archive `temp` directories.
- `apps/api/src/modules/research/research.module.ts` — unused `SettingsService` provider
  and `ContactDiscoveryModule` import removed.
- `apps/api/src/modules/research/research.service.ts` — `start()` throws
  `ServiceUnavailableException` (503).
- `apps/api/src/modules/communication-history/communication-history.module.ts`,
  `communication-history.semantic.classifier.ts` — platform imports.
- `apps/api/src/modules/contact-discovery-pipeline/contact-discovery.live.ts` — platform
  import.
- `apps/api/src/modules/lead-qualification/{discovery,engine,module,semantic}.ts` —
  platform imports.
- `apps/api/test/llm-chat.test.ts` — platform imports; local test key so the unit test
  does not depend on the developer's environment.

Moved:

- `apps/api/src/modules/research_old_copy/**` → `apps/api/archive/research_old_copy/**`
  (implementation preserved; outside `src`, no longer compiled).
- 14 archived research test files and `v5-16-domains.json` →
  `apps/api/archive/research_old_copy/test/**`, unchanged, so the active suite tests only
  active code.

Unchanged but present in the working tree from the owner's clean-slate change: the stub
`research.controller.ts` and the deleted Stage 01–04 files under
`apps/api/src/modules/research/**`.

## 9. Scope compliance

- Only the authorized technical preparation was implemented; research behavior was not
  designed or changed.
- The archived implementation's 14 test files and its fixture were **relocated
  unchanged** with the archived code. No assertion was modified and no test was deleted.
  This is the isolation step required to keep the active suite meaningful; if the owner
  considers test relocation outside the authorization, it is a clean revert.
- The `POTENTIAL_BUYER` scope decision was recorded and not implemented.
- No commit, push, deployment, database change or paid call.

## 10. Remaining limitations and blockers

1. The archive is present on disk but **untracked**. A `git clean -fd` would remove it.
   Durable preservation needs a separate preservation commit (not authorized here). Its
   211 run dumps (~31 MB) are gitignored.
2. The archive is preserved as source, not as a runnable service: it sits outside `src`
   and its relative imports (e.g. `../../generated/prisma`) no longer resolve.
3. `docs/system/research.md`, `docs/decisions/ADR-001-research-pipeline.md`, `TODO.md` and
   `HANDOVER.md` still describe the archived implementation. They are now historical;
   updating them is a separate documentation task.
4. The research endpoint returns 503, so the web research UI surfaces an error until v2
   is implemented. This is intentional.
5. The historical 38 / 48 / 13 figures remain as documented in the methodology; no
   database inspection was performed in this task.
6. The commercial risk of excluding `POTENTIAL_BUYER` from v1 is recorded in the
   methodology; it is a product-owner accepted risk, not a technical limitation.

## 11. Execution notes

- **Platform layout.** `llm` (client, model config, contract types), `search` (Exa),
  `scrape` (Firecrawl), `http` (timeout helper). No `PlatformModule` was added: the
  clients are stateless functions, so a Nest module would export no provider and would
  only add ceremony. If v2 introduces DI-based clients, the module boundary can be added
  then without changing the import paths.
- **Research module.** The stub's `SettingsService` provider was a second instance
  created outside `SettingsModule`'s scope (the service depends on `PrismaService`), and
  `ContactDiscoveryModule` was not used by the stub. Both were removed; the endpoint now
  fails explicitly instead of returning a fake job.
- **Test suite.** Before the change the suite was red because 26 test files could not
  resolve the removed `research` module. After the isolation, 14 of them test the
  archived implementation and were relocated with it; the remaining suite is green.

## 12. Closure (2026-12-03)

The owner approved SDR-013 as `DONE / HUMAN_APPROVED` based on the delivered report and
required the final documentation corrections:

- `AGENTS.md` names `docs/RESEARCH-METHODOLOGY.md` as the research methodology authority
  in *Start here*, *Research* and *Documentation authorities*.
- The same authority replaced the stale `docs/system/research.md` pointer in the
  SDR-specific discrepancy rule.
- `docs/system/research.md` is marked as the archived implementation and is not an
  instruction for the active research module.
- The task registry records SDR-013 as `DONE / HUMAN_APPROVED`.
- The changes are committed and pushed.

No application code was changed, the technical debt was not addressed, and no new tasks
were created.
