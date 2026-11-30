import { Injectable } from '@nestjs/common';

import {
  MailboxSyncService,
} from '../mailbox-sync/mailbox-sync.service.js';
import type { MailboxAccountCoverage } from '../mailbox-sync/mailbox-sync.types.js';

import type { FirstContactMailboxPort } from './first-contact.ports.js';
import type { MailboxCoverage } from './first-contact.types.js';

function toCoverage(
  account: MailboxAccountCoverage,
): MailboxCoverage['accounts'][number] {
  return {
    emailAccountId: account.emailAccountId,
    emailAddress: account.emailAddress,
    enabled: account.enabled,
    status: account.status,
    sentFolderFound: account.sentFolderFound,
    sentInitialSyncCompleted: account.sentInitialSyncCompleted,
    lastSuccessAt: account.lastSuccessAt?.toISOString() ?? null,
    failureCode: account.failureCode,
  };
}

function summarize(
  accounts: readonly MailboxAccountCoverage[],
  completedAccountIds: ReadonlySet<string> | null,
  completedThisRun: boolean,
): MailboxCoverage {
  const mapped = accounts.map(toCoverage);

  if (mapped.length === 0) {
    return {
      complete: false,
      failureCode: 'NO_ENABLED_ACCOUNT',
      accounts: mapped,
    };
  }

  let failureCode: string | null = null;

  const complete = mapped.every((account) => {
    const syncedThisRun =
      completedThisRun &&
      (completedAccountIds === null ||
        completedAccountIds.has(account.emailAccountId));
    const usable =
      syncedThisRun &&
      account.sentFolderFound &&
      account.sentInitialSyncCompleted;

    if (usable) return true;

    if (failureCode === null) {
      failureCode =
        account.failureCode ??
        (!account.sentFolderFound
          ? 'SENT_FOLDER_MISSING'
          : !account.sentInitialSyncCompleted
            ? 'SENT_INITIAL_SYNC_INCOMPLETE'
            : 'MAILBOX_SYNC_INCOMPLETE');
    }

    return false;
  });

  return { complete, failureCode, accounts: mapped };
}

/**
 * Adapter over the existing mailbox acquisition. The coverage gate fails closed:
 * every enabled account must have completed this run and must have a fully
 * scanned Sent folder before "no prior contact" can be used as eligibility
 * input.
 */
@Injectable()
export class FirstContactMailboxAdapter implements FirstContactMailboxPort {
  constructor(private readonly mailbox: MailboxSyncService) {}

  async syncMailboxes(): Promise<MailboxCoverage> {
    const outcomes = await this.mailbox.syncEnabledAccounts();
    const completed = new Set(
      outcomes
        .filter((outcome) => outcome.status === 'COMPLETE')
        .map((outcome) => outcome.accountId),
    );
    const accounts = await this.mailbox.getCoverage();

    return summarize(accounts, completed, true);
  }

  async syncAccount(emailAccountId: string): Promise<MailboxCoverage> {
    const outcome = await this.mailbox.syncAccount(emailAccountId);
    const accounts = (await this.mailbox.getCoverage()).filter(
      (account) => account.emailAccountId === emailAccountId,
    );

    return summarize(
      accounts,
      new Set(outcome.status === 'COMPLETE' ? [emailAccountId] : []),
      true,
    );
  }

  async getCoverage(): Promise<MailboxCoverage> {
    const accounts = await this.mailbox.getCoverage();

    return summarize(
      accounts,
      new Set(
        accounts
          .filter((account) => account.status !== 'FAILED')
          .map((account) => account.emailAccountId),
      ),
      true,
    );
  }
}
