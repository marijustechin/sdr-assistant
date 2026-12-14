'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';

import type { CommunicationOverview } from '@/entities/research/client';
import { checkAllMailboxesAction } from '@/features/track-research/api/check-all-mailboxes-action';
import { formatDateTime } from '@/shared/lib/format';
import { toast } from '@/shared/lib/toast';

type ResearchesCommunicationSummaryProps = {
  readonly overview: CommunicationOverview | null;
  readonly error: string | null;
};

/**
 * Cross-research Communication summary at the top of the Researches page.
 *
 * The check-all action starts the existing per-account manual synchronization.
 * While any account is running (or for a short window just after starting),
 * the server page is refreshed until the overview reports completion.
 */
export function ResearchesCommunicationSummary({
  overview,
  error,
}: ResearchesCommunicationSummaryProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [pollUntil, setPollUntil] = useState<number | null>(null);

  const running =
    overview?.mailboxes.some((mailbox) => mailbox.running) ?? false;
  const hasEnabledMailboxes = (overview?.mailboxes.length ?? 0) > 0;
  const checking = pending || running || pollUntil !== null;

  useEffect(() => {
    if (!running && pollUntil === null) return;

    const timer = setInterval(() => {
      router.refresh();
    }, 2_500);

    return () => clearInterval(timer);
  }, [running, pollUntil, router]);

  useEffect(() => {
    if (pollUntil === null) return;

    const timer = setTimeout(
      () => {
        setPollUntil(null);
      },
      Math.max(0, pollUntil - Date.now()),
    );

    return () => clearTimeout(timer);
  }, [pollUntil]);

  function handleCheckAll(): void {
    startTransition(async () => {
      const result = await checkAllMailboxesAction();

      if (!result.ok) {
        toast.error('Could not start the mailbox checks', {
          description: result.message,
        });
        return;
      }

      setPollUntil(Date.now() + 8_000);
      router.refresh();
    });
  }

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Communication</h2>
          <p className="muted">
            Results across all researches and mailbox checks.
          </p>
        </div>
        <button
          type="button"
          className="button"
          onClick={handleCheckAll}
          disabled={!hasEnabledMailboxes || checking}
          aria-busy={checking}
        >
          {checking ? 'Checking mailboxes…' : 'Check all mailboxes'}
        </button>
      </div>

      {error !== null ? (
        <p className="form-error" role="alert">
          Could not load the communication summary: {error}
        </p>
      ) : overview === null ? (
        <p className="form-error" role="alert">
          Communication summary is unavailable.
        </p>
      ) : (
        <>
          {!hasEnabledMailboxes && (
            <p className="hint">
              No enabled mailboxes to check. Add or enable an account in
              Settings → Email accounts.
            </p>
          )}

          <dl className="contact-totals">
            <div>
              <dt>Emails sent</dt>
              <dd>{overview.summary.emailsSent}</dd>
            </div>
            <div>
              <dt>Replied companies</dt>
              <dd>{overview.summary.repliedCompanies}</dd>
            </div>
            <div>
              <dt>Interested companies</dt>
              <dd>{overview.summary.interestedCompanies}</dd>
            </div>
          </dl>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {running && (
              <span className="status muted" role="status" aria-live="polite">
                <span className="dot" aria-hidden="true" />
                Checking mailboxes…
              </span>
            )}
            {overview.lastCheckAt === null ? (
              <span className="muted">
                {running
                  ? 'No successful check recorded yet.'
                  : 'No mailbox checks recorded yet.'}
              </span>
            ) : overview.allCheckedAt !== null && !overview.checkTimesDiffer ? (
              <span className="muted">
                All mailboxes last checked:{' '}
                {formatDateTime(overview.allCheckedAt)}
              </span>
            ) : (
              <span className="muted">
                Most recent successful mailbox check:{' '}
                {formatDateTime(overview.lastCheckAt)}
                {overview.checkTimesDiffer
                  ? ' — mailboxes were checked at different times.'
                  : overview.allCheckedAt === null
                    ? ' — not all mailboxes have been checked yet.'
                    : ''}
              </span>
            )}
          </div>

          {(overview.checkTimesDiffer ||
            (overview.lastCheckAt !== null && overview.allCheckedAt === null) ||
            overview.mailboxes.some(
              (mailbox) => mailbox.failureCode !== null,
            )) && (
            <details className="stage05-details mt-2">
              <summary>Mailbox check details</summary>
              <ul className="hint">
                {overview.mailboxes.map((mailbox) => (
                  <li key={mailbox.emailAccountId}>
                    {mailbox.emailAddress}:{' '}
                    {mailbox.lastSuccessAt === null
                      ? 'never checked successfully'
                      : formatDateTime(mailbox.lastSuccessAt)}
                    {mailbox.running ? ' — checking now' : ''}
                    {mailbox.failureCode === null
                      ? ''
                      : ` — last error: ${mailbox.failureCode}`}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
