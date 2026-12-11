# Archived Contact Discovery V1/V2 and Lead Qualification

This directory preserves the superseded Stage 05 implementation as historical
reference. Nothing here is compiled, imported or executed by the application.

- `src/lead-qualification/` — the SDR-016/SDR-017 Lead Qualification V2 module,
  including `contact-discovery/` (V2.1), the V1 discovery/engine helpers and the
  old Research completion automation.
- `test/` — the corresponding tests. They are not part of the active suite.

The database tables `lead_qualification_runs`, `lead_qualification_results` and
`research_recipients` are **not** archived or migrated. Contact Discovery V3
continues to use them as a storage contract, so old runs/results/queues remain
readable and their history is preserved. Old rows are never rewriteable and
their version can never become send-eligible again.

Replacement: `apps/api/src/modules/contact-discovery/` (SDR-018).
