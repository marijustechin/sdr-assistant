'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';

import {
  describeMailboxSyncFailure,
  fetchMailboxSyncStatusClient,
  mailboxSyncStatusLabel,
  type MailboxSyncStatus,
} from '@/entities/email-account/client';
import { formatDateTime } from '@/shared/lib/format';
import { toast } from '@/shared/lib/toast';

import { checkMailNowAction } from '../api/action';

const POLL_INTERVAL_MS = 2_000;
const IDLE_POLL_INTERVAL_MS = 15_000;
const MANUAL_POLL_WINDOW_MS = 60_000;

type EmailAccountMailboxSyncProps = {
  readonly accountId: string;
  readonly enabled: boolean;
  readonly initial: MailboxSyncStatus | null;
  readonly initialError?: string;
};

function toneClass(status: MailboxSyncStatus | null, enabled: boolean): string {
  if (!enabled) return 'status muted';
  if (status === null) return 'status error';
  if (status.status === 'FAILED') return 'status error';
  if (status.status === 'RUNNING') return 'status ok';
  if (status.status === 'IDLE') return 'status ok';
  return 'status muted';
}

function statusLabel(
  status: MailboxSyncStatus | null,
  enabled: boolean,
): string {
  if (!enabled) return 'Sync paused';
  if (status === null) return 'Status unavailable';
  if (status.status === 'RUNNING') {
    return status.running ? 'Checking…' : 'Interrupted';
  }

  return mailboxSyncStatusLabel(status.status);
}

function nextCheckLabel(
  status: MailboxSyncStatus | null,
  enabled: boolean,
): string {
  if (!enabled || status === null) return '—';
  if (status.running) return 'Running now';
  if (status.due) return 'Due now';
  if (status.nextScheduledAt !== null) {
    return formatDateTime(status.nextScheduledAt);
  }

  return '—';
}

/**
 * Compact per-account mailbox synchronization status and manual action.
 *
 * The server passes the first status. While a run is active, or for a short
 * window after a manual start, the component polls the same-origin status
 * route. Only counters, cursors, schedule and safe failure text are rendered.
 */
export function EmailAccountMailboxSync({
  accountId,
  enabled,
  initial,
  initialError,
}: EmailAccountMailboxSyncProps) {
  const [status, setStatus] = useState<MailboxSyncStatus | null>(initial);
  const [manualStartedAt, setManualStartedAt] = useState<number | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const refresh = useCallback(async () => {
    const result = await fetchMailboxSyncStatusClient(accountId);

    if (result.ok) {
      setStatus(result.data);
      setPollError(null);
    } else {
      setPollError(result.message);
    }
  }, [accountId]);

  const running = status?.running === true;
  const shouldPoll = pending || running || manualStartedAt !== null;

  useEffect(() => {
    if (manualStartedAt === null) return;

    const timer = setTimeout(() => {
      setManualStartedAt(null);
    }, MANUAL_POLL_WINDOW_MS);

    return () => clearTimeout(timer);
  }, [manualStartedAt]);

  useEffect(() => {
    if (!shouldPoll) return;

    let active = true;
    const initial = setTimeout(() => {
      if (active) void refresh();
    }, 0);
    const timer = setInterval(() => {
      if (active) void refresh();
    }, POLL_INTERVAL_MS);

    return () => {
      active = false;
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [shouldPoll, refresh]);

  // A slow refresh keeps the status reasonably current while an automatic
  // scheduled run starts or completes on an otherwise idle page.
  useEffect(() => {
    if (!enabled || shouldPoll) return;

    const timer = setInterval(() => {
      void refresh();
    }, IDLE_POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [enabled, shouldPoll, refresh]);

  function handleCheck(): void {
    startTransition(async () => {
      const result = await checkMailNowAction(accountId);

      if (!result.ok) {
        toast.error('Could not start the mailbox check', {
          description: result.message,
        });
        await refresh();
        return;
      }

      setManualStartedAt(Date.now());
      toast.success('Mailbox check started');
      await refresh();
    });
  }

  const disabled = !enabled || pending || running;
  const failure = describeMailboxSyncFailure(status?.failureCode ?? null);

  return (
    <div className="mt-3 grid gap-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={toneClass(status, enabled)}>
          <span className="dot" aria-hidden="true" />
          {statusLabel(status, enabled)}
        </span>

        <button
          type="button"
          className="button small secondary"
          onClick={handleCheck}
          disabled={disabled}
          aria-busy={pending || running}
          title={
            !enabled
              ? 'Disabled accounts cannot be synchronized.'
              : running
                ? 'A mailbox check is already running.'
                : undefined
          }
        >
          {pending ? 'Starting…' : running ? 'Checking…' : 'Check mail now'}
        </button>
      </div>

      {status !== null && (
        <>
          <p className="muted">
            Last successful check:{' '}
            {status.lastSuccessAt === null
              ? 'Never'
              : formatDateTime(status.lastSuccessAt)}
          </p>
          <p className="muted">
            {status.totals.total} messages · {status.totals.inbound} received ·{' '}
            {status.totals.outbound} sent
          </p>
          <p className="muted">New in last check: {status.lastRunImported}</p>
          <p className="muted">Next check: {nextCheckLabel(status, enabled)}</p>

          {running && (
            <p className="muted">
              Importing… {status.lastRunImported} messages so far
            </p>
          )}

          {failure !== null && (
            <p className="field-error" role="status">
              {failure}
            </p>
          )}
        </>
      )}

      {status === null && initialError !== undefined && (
        <p className="field-error" role="status">
          {initialError}
        </p>
      )}

      {pollError !== null && (
        <p className="field-error" role="status">
          Status refresh failed: {pollError}
        </p>
      )}
    </div>
  );
}
