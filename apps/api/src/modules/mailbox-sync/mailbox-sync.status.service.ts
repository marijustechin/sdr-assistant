import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { SettingsService } from '../settings/settings.service.js';
import type { MailboxPersistence } from './mailbox-sync.persistence.js';
import { computeMailboxSyncSchedule, MAILBOX_SYNC_FREQUENCY_KEY } from './mailbox-sync.schedule.js';
import {
  MAILBOX_PERSISTENCE,
  MAILBOX_SYNC_OPTIONS,
} from './mailbox-sync.tokens.js';
import type {
  MailboxFolderRole,
  MailboxMessageSummary,
  MailboxSyncOptions,
  MailboxSyncStatus,
} from './mailbox-sync.types.js';

export type MailboxSyncStatusValue =
  | 'NOT_SYNCED'
  | MailboxSyncStatus;

export type MailboxSyncFolderStatus = {
  readonly role: MailboxFolderRole;
  readonly importedCount: number;
  readonly lastUid: string | null;
  readonly uidNext: string | null;
  readonly initialSyncCompleted: boolean;
};

export type MailboxSyncStatusResponse = {
  readonly accountId: string;
  readonly enabled: boolean;
  readonly status: MailboxSyncStatusValue;
  readonly running: boolean;
  readonly lastSuccessAt: string | null;
  readonly lastAttemptAt: string | null;
  readonly nextScheduledAt: string | null;
  readonly due: boolean;
  readonly lastRunImported: number;
  readonly totals: MailboxMessageSummary;
  readonly folders: MailboxSyncFolderStatus[];
  readonly failureCode: string | null;
};

function iso(value: Date | null | undefined): string | null {
  return value === null || value === undefined ? null : value.toISOString();
}

/**
 * Read-only synchronization status for the account-management UI. It exposes
 * counts, cursors, schedule and safe failure metadata only; message subjects,
 * participants and bodies are never selected.
 */
@Injectable()
export class MailboxSyncStatusService {
  constructor(
    @Inject(MAILBOX_PERSISTENCE)
    private readonly persistence: MailboxPersistence,
    private readonly settings: SettingsService,
    @Inject(MAILBOX_SYNC_OPTIONS)
    private readonly options: MailboxSyncOptions,
  ) {}

  async getStatus(accountId: string): Promise<MailboxSyncStatusResponse> {
    const account = await this.persistence.getAccount(accountId);

    if (account === null) {
      throw new NotFoundException(`Email account ${accountId} not found`);
    }

    const [state, folders, totals, perDay] = await Promise.all([
      this.persistence.getAccountState(accountId),
      this.persistence.listFolderStates(accountId),
      this.persistence.getMessageSummary(accountId),
      this.settings.getNumber(MAILBOX_SYNC_FREQUENCY_KEY),
    ]);
    const now = this.options.now();
    const schedule = computeMailboxSyncSchedule(state, now, perDay);
    const status: MailboxSyncStatusValue =
      state === null ? 'NOT_SYNCED' : state.status;

    return {
      accountId,
      enabled: account.enabled,
      status,
      running: schedule.running,
      lastSuccessAt: iso(state?.lastSuccessAt),
      lastAttemptAt: iso(state?.lastAttemptAt),
      nextScheduledAt:
        account.enabled && schedule.nextScheduledAt !== null
          ? schedule.nextScheduledAt.toISOString()
          : null,
      due: account.enabled ? schedule.due : false,
      lastRunImported: state?.lastRunImported ?? 0,
      totals,
      folders: folders.map((folder) => ({
        role: folder.role,
        importedCount: folder.importedCount,
        lastUid: String(folder.lastUid),
        uidNext:
          folder.uidNext === null ? null : String(folder.uidNext),
        initialSyncCompleted: folder.initialSyncCompleted,
      })),
      failureCode: state?.failureCode ?? null,
    };
  }
}
