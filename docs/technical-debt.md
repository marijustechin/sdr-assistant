# Technical debt

Open, non-blocking debt recorded by the owner on 2026-12-03. This is not a task list and
does not authorize work; fixing an item requires an explicitly assigned task.

## TD-1 — Private cross-module imports

SDR-014 removed both module cycles and moved shared infrastructure into `platform`. The
imports below remain one-way and acyclic, but they still reach into another module's
implementation files instead of a declared public interface. They are recorded here and
deliberately not fixed.

| ID | Importer | Imported from | Imported private files | Imports / target files / source files |
| --- | --- | --- | --- | --- |
| TD-1.1 | `research-communication` | `first-contact` | `demo`, `email`, `guard`, `profile`, `types`, `recipient-selection` | 7 / 6 / 2 |
| TD-1.2 | `first-contact` | `communication-history` | `addresses`, `index.service`, `semantic.service`, `service`, `types` | 16 / 6 / 10 |
| TD-1.3 | `first-contact` | `mailbox-sync` | `folder-discovery`, `message.identity`, `types`; also the service file | 7 / 5 / 5 |
| TD-1.4 | `first-contact` | `outreach-email` | `types`, `tokens`, `smtp-mail-sender` | 9 / 5 / 5 |
| TD-1.5 | `first-contact` | `email-accounts` | `email-connection-errors`, `email-connection.constants`, `email-connection.tokens` | 6 / 3 / 3 |
| TD-1.6 | `mailbox-sync` | `email-accounts` | same three connection files | 5 / 3 / 3 |
| TD-1.7 | `outreach-email` | `email-accounts` | same three connection files | 5 / 3 / 3 |
| TD-1.8 | `mailbox-sync` | `communication-history` | `index.service` file; the module import is public | 2 / 2 / 2 |
| TD-1.9 | `mailbox-sync` | `settings` | `settings.service` file; the module import is public | 3 / 2 / 3 |

Notes:

- "Imports" counts every `import ... from` statement, not distinct symbols.
- Some imported symbols are already exported by the target NestJS module or are provider
  tokens. The debt is that no module declares a public contract file, so the private file
  path is the de facto interface.
- `prisma` and `platform` imports are infrastructure dependencies and are not debt.
- Fixing TD-1 requires per-module public interfaces or DI rewiring. It touches the
  `first-contact` sending path and must be a separate, explicitly approved change.
