'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';

import {
  describeMailboxSyncFailure,
  fetchMailboxSyncStatusClient,
  type MailboxSyncStatus,
} from '@/entities/email-account/client';
import type {
  CommunicationReplies,
  FirstContactCounts,
  RecipientCheck,
} from '@/entities/research/client';
import { formatDateTime } from '@/shared/lib/format';
import { toast } from '@/shared/lib/toast';

import { checkResearchMailboxAction } from '../api/check-research-mailbox-action';
import { totalRecipients } from '../model/first-contact';
import { RECIPIENT_CHECK_FAILURE_LABELS } from '../model/recipient-check';

type CommunicationOverviewProps = {
  readonly counts: FirstContactCounts;
  readonly replies: CommunicationReplies;
  readonly account: {
    readonly id: string;
    readonly emailAddress: string;
    readonly enabled: boolean;
  } | null;
  readonly onMailboxChecked: () => void;
  readonly recipientCheck: RecipientCheck | null;
  readonly recipientCheckError: string | null;
  readonly checkingRecipients: boolean;
  readonly onCheckRecipients: () => void;
};

const POLL_INTERVAL_MS = 2_000;
const MAX_POLL_ATTEMPTS = 30;

function checkFailureMessage(code: string | null): string {
  if (code !== null) {
    return (
      RECIPIENT_CHECK_FAILURE_LABELS[code] ??
      'The recipient check did not complete.'
    );
  }
  return 'The recipient check did not complete.';
}

/**
 * Result-first Communication summary for one research.
 *
 * "Check mailbox now" synchronizes mail and processes replies. "Check
 * recipients" is a separate read-only preview of send eligibility; it never
 * starts an execution or freezes the recipient queue. Eligibility cards stay
 * empty until a current check exists.
 */
export function CommunicationOverview({
  counts,
  replies,
  account,
  onMailboxChecked,
  recipientCheck,
  recipientCheckError,
  checkingRecipients,
  onCheckRecipients,
}: CommunicationOverviewProps) {
  const [status, setStatus] = useState<MailboxSyncStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [polling, setPolling] = useState(false);
  const [baseline, setBaseline] = useState<{
    readonly lastAttemptAt: string | null;
    readonly lastSuccessAt: string | null;
  } | null>(null);

  const prepared = totalRecipients(counts);
  const accountId = account?.id ?? null;
  const checkRunning = recipientCheck?.status === 'RUNNING';
  const checkSummary =
    recipientCheck?.status === 'COMPLETED' &&
    !recipientCheck.stale &&
    recipientCheck.summary !== null
      ? recipientCheck.summary
      : null;
  const progressPercent =
    recipientCheck !== null && recipientCheck.totalCount > 0
      ? Math.min(
          100,
          Math.round(
            (recipientCheck.processedCount / recipientCheck.totalCount) * 100,
          ),
        )
      : 0;

  const refreshStatus =
    useCallback(async (): Promise<MailboxSyncStatus | null> => {
      if (accountId === null) return null;

      const result = await fetchMailboxSyncStatusClient(accountId);

      if (!result.ok) {
        setStatusError(result.message);
        return null;
      }

      setStatus(result.data);
      setStatusError(null);
      return result.data;
    }, [accountId]);

  useEffect(() => {
    if (accountId === null) return;

    const timer = setTimeout(() => {
      void refreshStatus();
    }, 0);

    return () => clearTimeout(timer);
  }, [accountId, refreshStatus]);

  const shouldPoll = polling || status?.running === true;

  useEffect(() => {
    if (!shouldPoll || accountId === null) return;

    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;

      void (async () => {
        const next = await refreshStatus();

        if (next === null) {
          if (attempts >= MAX_POLL_ATTEMPTS) setPolling(false);
          return;
        }

        const changed =
          baseline !== null &&
          (next.lastAttemptAt !== baseline.lastAttemptAt ||
            next.lastSuccessAt !== baseline.lastSuccessAt);

        const wasRunning = status?.running === true;

        if (
          (!next.running && (changed || wasRunning)) ||
          attempts >= MAX_POLL_ATTEMPTS
        ) {
          setPolling(false);
          onMailboxChecked();
        }
      })();
    }, POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [
    shouldPoll,
    accountId,
    baseline,
    onMailboxChecked,
    refreshStatus,
    status?.running,
  ]);

  const checking = pending || polling || status?.running === true;

  function handleCheck(): void {
    if (
      account === null ||
      !account.enabled ||
      checking ||
      checkingRecipients
    ) {
      return;
    }

    startTransition(async () => {
      const current = status ?? (await refreshStatus());

      setBaseline(
        current === null
          ? null
          : {
              lastAttemptAt: current.lastAttemptAt,
              lastSuccessAt: current.lastSuccessAt,
            },
      );

      const result = await checkResearchMailboxAction(account.id);

      if (!result.ok) {
        toast.error('Could not start the mailbox check', {
          description: result.message,
        });
        await refreshStatus();
        return;
      }

      setPolling(true);
      await refreshStatus();
    });
  }

  const failure =
    status?.failureCode === null || status?.failureCode === undefined
      ? null
      : describeMailboxSyncFailure(status.failureCode);

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Communication overview</h2>
          <p className="muted">
            Prepared recipients, recipient eligibility, send results and replies
            for this research.
          </p>
        </div>
        <div className="actions">
          <button
            type="button"
            className="button small"
            onClick={onCheckRecipients}
            disabled={checkingRecipients || checking || prepared === 0}
            aria-busy={checkingRecipients}
            title="Check recipient eligibility without starting a send."
          >
            {checkingRecipients ? 'Checking recipients…' : 'Check recipients'}
          </button>
          <button
            type="button"
            className="button small secondary"
            onClick={handleCheck}
            disabled={
              account === null ||
              !account.enabled ||
              checking ||
              checkingRecipients
            }
            aria-busy={checking}
            title={
              account === null
                ? 'Assign an email account in Settings first.'
                : !account.enabled
                  ? 'The assigned email account is disabled.'
                  : undefined
            }
          >
            {checking ? 'Checking mailbox…' : 'Check mailbox now'}
          </button>
        </div>
      </div>

      <dl className="communication-overview mt-4 grid gap-2 sm:grid-cols-2">
        <div className="rounded border border-border p-2">
          <dt className="muted text-xs font-semibold">Prepared recipients</dt>
          <dd className="mt-1 text-base font-semibold">{prepared}</dd>
        </div>
        <div className="rounded border border-border p-2">
          <dt className="muted text-xs font-semibold">
            Previously contacted for this product
          </dt>
          <dd className="mt-1 text-base font-semibold">
            {checkSummary === null ? '—' : checkSummary.previouslyContacted}
          </dd>
        </div>
        <div className="rounded border border-border p-2">
          <dt className="muted text-xs font-semibold">
            Other excluded recipients
          </dt>
          <dd className="mt-1 text-base font-semibold">
            {checkSummary === null ? '—' : checkSummary.otherExcluded}
          </dd>
        </div>
        <div className="rounded border border-border p-2">
          <dt className="muted text-xs font-semibold">Eligible recipients</dt>
          <dd className="mt-1 text-base font-semibold">
            {checkSummary === null ? '—' : checkSummary.eligible}
          </dd>
        </div>
        <div className="rounded border border-border p-2">
          <dt className="muted text-xs font-semibold">Sent emails</dt>
          <dd className="mt-1 text-base font-semibold">{counts.SENT}</dd>
        </div>
        <div className="rounded border border-border p-2">
          <dt className="muted text-xs font-semibold">Replied companies</dt>
          <dd className="mt-1 text-base font-semibold">
            {replies.summary.repliedCompanies}
          </dd>
        </div>
        <div className="rounded border border-border p-2">
          <dt className="muted text-xs font-semibold">Interested companies</dt>
          <dd className="mt-1 text-base font-semibold">
            {replies.summary.interested}
          </dd>
        </div>
      </dl>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {checkRunning ? (
          <>
            <p className="hint" role="status" aria-live="polite">
              Checking recipients… {recipientCheck.processedCount}/
              {recipientCheck.totalCount}
            </p>
            <progress
              className="w-full"
              max={Math.max(1, recipientCheck.totalCount)}
              value={recipientCheck.processedCount}
              aria-label="Recipient check progress"
            >
              {progressPercent}%
            </progress>
          </>
        ) : checkingRecipients ? (
          <p className="hint" role="status" aria-live="polite">
            Checking recipients…
          </p>
        ) : recipientCheckError !== null ? (
          <p className="field-error" role="alert">
            Recipient check unavailable: {recipientCheckError}
          </p>
        ) : recipientCheck === null ? (
          <p className="hint">
            Recipients have not been checked yet. Run Check recipients to see
            who is eligible before starting a send.
          </p>
        ) : recipientCheck.status === 'FAILED' ? (
          <p className="field-error" role="alert">
            {checkFailureMessage(recipientCheck.failureCode)} Try again.
          </p>
        ) : recipientCheck.stale ? (
          <p className="field-error" role="alert">
            Data changed since the last check. Run Check recipients again.
            {recipientCheck.lastCheckedAt === null
              ? ''
              : ` Last check: ${formatDateTime(recipientCheck.lastCheckedAt)}.`}
          </p>
        ) : (
          <>
            <p className="hint">
              {recipientCheck.lastCheckedAt === null
                ? 'Recipient check completed.'
                : `Last recipient check: ${formatDateTime(
                    recipientCheck.lastCheckedAt,
                  )}`}
            </p>
            {checkSummary !== null &&
              checkSummary.checked !== checkSummary.prepared && (
                <p className="hint">
                  Eligibility was rechecked for {checkSummary.checked} of{' '}
                  {checkSummary.prepared} recipients; sent or uncertain
                  recipients were not rechecked.
                </p>
              )}
          </>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {account === null ? (
          <p className="hint">
            No email account is assigned to this research. Assign one in
            Settings to check the mailbox.
          </p>
        ) : !account.enabled ? (
          <p className="hint">
            The assigned email account is disabled. Enable it in Settings to
            check the mailbox.
          </p>
        ) : checking ? (
          <p className="hint" role="status" aria-live="polite">
            Checking mailbox and processing new replies…
          </p>
        ) : failure !== null ? (
          <p className="field-error" role="status">
            {failure}
          </p>
        ) : status?.lastSuccessAt !== null &&
          status?.lastSuccessAt !== undefined ? (
          <p className="hint">
            Last successful check: {formatDateTime(status.lastSuccessAt)}
          </p>
        ) : (
          <p className="hint">
            No mailbox check recorded yet for {account.emailAddress}.
          </p>
        )}

        {statusError !== null && (
          <p className="field-error" role="status">
            Mailbox status unavailable: {statusError}
          </p>
        )}
      </div>
    </section>
  );
}
