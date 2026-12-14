'use client';

import { useEffect, useId, useRef, useState } from 'react';

import {
  fetchFirstContactSuppressions,
  fetchResearchRecipientQueue,
  type FirstContactSuppression,
  type RecipientCheck,
  type RecipientQueue,
} from '@/entities/research/client';
import { formatDateTime } from '@/shared/lib/format';
import { toast } from '@/shared/lib/toast';

import { suppressCompanyAction } from '../api/suppress-company-action';
import { unsuppressCompanyAction } from '../api/unsuppress-company-action';
import {
  RECIPIENT_CHECK_CATEGORY_LABELS,
  recipientCheckItemDetail,
} from '../model/recipient-check';
import {
  RECIPIENT_SKIP_REASON_LABELS,
  RECIPIENT_STATUS_HINTS,
  RECIPIENT_STATUS_LABELS,
  RECIPIENT_STATUS_TONES,
} from '../model/first-contact';
import {
  EFFECTIVE_EMAIL_SOURCE_LABELS,
  RECIPIENT_QUEUE_PAGE_SIZE,
  RECIPIENT_SELECTION_REASON_LABELS,
  recipientDisplayName,
  recipientQueueRange,
  type RecipientQueueData,
} from '../model/recipient-queue';
import { recipientSuppressionState } from '../model/suppression-state';

const SEARCH_DELAY_MS = 250;

type ResearchCommunicationProps = {
  readonly researchId: string;
  readonly initial: RecipientQueueData;
  readonly suppressions: readonly FirstContactSuppression[];
  /** Bumped when the first-contact execution progresses, to refetch the page. */
  readonly refreshToken?: number;
  readonly onSuppressionChanged?: () => void;
  readonly recipientCheck: RecipientCheck | null;
  readonly recipientCheckError: string | null;
};

/**
 * Communication tab: the automatically prepared recipient queue.
 *
 * The first page is rendered from the server (which also ensured preparation),
 * so opening the tab performs no write. Search and page changes read later pages
 * through the same-origin route handler. The view never offers sending: a
 * prepared recipient is not eligible, authorized or sent.
 */
export function ResearchCommunication({
  researchId,
  initial,
  suppressions,
  refreshToken = 0,
  onSuppressionChanged,
  recipientCheck,
  recipientCheckError,
}: ResearchCommunicationProps) {
  const id = useId();
  const [queue, setQueue] = useState<RecipientQueue | null>(
    initial.state === 'ready' ? initial.queue : null,
  );
  const [error, setError] = useState<string | null>(
    initial.state === 'error' ? initial.message : null,
  );
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [suppressionRows, setSuppressionRows] = useState<
    readonly FirstContactSuppression[]
  >([...suppressions]);
  const [suppressingDomain, setSuppressingDomain] = useState<string | null>(
    null,
  );
  const [removingSuppressionId, setRemovingSuppressionId] = useState<
    string | null
  >(null);
  const localSuppressionMutation = useRef(false);
  // The server already rendered the unfiltered first page. Remember which
  // request the mounted view represents so a mount (including React's
  // development StrictMode double effect) never issues a redundant read; any
  // real query, page, explicit retry or execution-progress refresh still fetches.
  const lastRequestKey = useRef(`${researchId}::1`);
  const currentCheck =
    recipientCheck?.status === 'COMPLETED' && !recipientCheck.stale
      ? recipientCheck
      : null;
  const checkItems = new Map(
    (currentCheck?.items ?? []).map((item) => [item.recipientId, item]),
  );

  // Re-read the global list when the tab mounts so a suppression created on the
  // global Settings page is reflected even if the server page was reused.
  useEffect(() => {
    const controller = new AbortController();

    fetchFirstContactSuppressions(controller.signal)
      .then((result) => {
        if (
          controller.signal.aborted ||
          localSuppressionMutation.current ||
          !result.ok
        ) {
          return;
        }

        setSuppressionRows(result.data);
      })
      .catch(() => {
        // The server-rendered list remains usable; a failed refresh is not fatal.
      });

    return () => controller.abort();
  }, [researchId]);

  useEffect(() => {
    const requestKey = `${researchId}:${query}:${page}`;

    if (
      refreshToken === 0 &&
      retryToken === 0 &&
      requestKey === lastRequestKey.current
    ) {
      return;
    }
    lastRequestKey.current = requestKey;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setIsLoading(true);

      fetchResearchRecipientQueue(
        researchId,
        { q: query, page, pageSize: RECIPIENT_QUEUE_PAGE_SIZE },
        controller.signal,
      )
        .then((result) => {
          if (controller.signal.aborted) return;
          setIsLoading(false);

          if (result.ok) {
            setQueue(result.data);
            setError(null);
          } else {
            setError(result.message);
          }
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setIsLoading(false);
          setError('Could not load the recipient queue.');
        });
    }, SEARCH_DELAY_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [researchId, query, page, retryToken, refreshToken]);

  function retry(): void {
    setError(null);
    setRetryToken((value) => value + 1);
  }

  function changeQuery(next: string): void {
    setQuery(next);
    setPage(1);
  }

  async function suppressCompany(domain: string): Promise<void> {
    if (suppressingDomain !== null) return;

    setSuppressingDomain(domain);

    try {
      const result = await suppressCompanyAction(researchId, domain);

      if (!result.ok) {
        toast.error('Could not suppress this company', {
          description: result.message,
        });
        return;
      }

      localSuppressionMutation.current = true;
      setSuppressionRows((current) => [
        result.suppression,
        ...current.filter((entry) => entry.id !== result.suppression.id),
      ]);
      toast.success(`Domain ${result.suppression.value} suppressed`);
      onSuppressionChanged?.();
    } finally {
      setSuppressingDomain(null);
    }
  }

  async function unsuppressCompany(
    suppression: FirstContactSuppression,
  ): Promise<void> {
    if (removingSuppressionId !== null) return;

    setRemovingSuppressionId(suppression.id);

    try {
      const result = await unsuppressCompanyAction(researchId, suppression.id);

      if (!result.ok) {
        toast.error('Could not unsuppress this company', {
          description: result.message,
        });
        return;
      }

      localSuppressionMutation.current = true;
      setSuppressionRows((current) =>
        current.filter((entry) => entry.id !== suppression.id),
      );
      toast.success(`Domain ${suppression.value} unsuppressed`);
      onSuppressionChanged?.();
    } finally {
      setRemovingSuppressionId(null);
    }
  }

  if (queue === null) {
    return (
      <section className="card">
        <h2>Recipient queue</h2>

        {error === null ? (
          <p role="status">Loading the prepared recipient queue…</p>
        ) : (
          <>
            <p className="form-error" role="alert">
              Could not prepare the recipient queue.
            </p>
            <p className="hint">{error}</p>
            <div className="actions">
              <button
                type="button"
                className="button secondary"
                onClick={retry}
              >
                Try again
              </button>
            </div>
          </>
        )}
      </section>
    );
  }

  const range = recipientQueueRange(queue);
  const hasSearch = query.trim() !== '';
  const canGoPrevious = !isLoading && queue.page > 1;
  const canGoNext = !isLoading && queue.page < range.pageCount;

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Recipient queue</h2>
          <p className="muted">Prepared recipient queue</p>
        </div>

        {queue.publication !== null && (
          <span className="muted">
            Stage 05 publication ·{' '}
            {formatDateTime(queue.publication.publishedAt)}
          </span>
        )}
      </div>

      <p className="hint">
        Prepared automatically from the published Stage 05 result. A prepared
        recipient is not yet eligible or authorized: the first-contact panel
        above controls any send, while Check recipients in the overview previews
        eligibility without starting an execution.
      </p>

      {recipientCheckError !== null ? (
        <p className="hint">
          Recipient eligibility is unavailable: {recipientCheckError}
        </p>
      ) : recipientCheck === null ? (
        <p className="hint">
          Recipient eligibility has not been checked yet. Use Check recipients
          in the overview.
        </p>
      ) : recipientCheck.status === 'RUNNING' ? (
        <p className="hint" role="status" aria-live="polite">
          Checking recipient eligibility… {recipientCheck.processedCount}/
          {recipientCheck.totalCount}
        </p>
      ) : recipientCheck.stale ? (
        <p className="field-error" role="alert">
          The recipient check is stale because the data changed. Run Check
          recipients again to refresh the per-recipient results.
        </p>
      ) : recipientCheck.status === 'FAILED' ? (
        <p className="field-error" role="alert">
          The recipient check did not complete. Run Check recipients again.
        </p>
      ) : null}

      {queue.frozen && (
        <p className="hint">
          This queue is frozen to its prepared Stage 05 run
          {queue.newerPublication === null
            ? '.'
            : `; a newer publication (${formatDateTime(
                queue.newerPublication.publishedAt,
              )}) exists and was not applied while a first-contact execution is present.`}
        </p>
      )}

      {queue.publication === null ? (
        <p className="muted" role="status">
          No published Stage 05 Contact Discovery result exists for this
          research. The queue is prepared automatically once a result is
          published.
        </p>
      ) : (
        <>
          <dl className="contact-totals">
            <div>
              <dt>Total companies</dt>
              <dd>{queue.totals.retainedCompanies}</dd>
            </div>
            <div>
              <dt>Prepared primary recipients</dt>
              <dd>{queue.totals.preparedRecipients}</dd>
            </div>
            <div>
              <dt>Alternative contacts</dt>
              <dd>{queue.totals.alternativeContacts}</dd>
            </div>
          </dl>

          {!queue.prepared && (
            <p className="hint">
              The current publication has not been prepared into the queue yet.
              Reload the research page to prepare it.
            </p>
          )}

          <div className="field filter-search stage05-search">
            <label htmlFor={`${id}-search`}>Search recipients</label>
            <input
              id={`${id}-search`}
              type="search"
              value={query}
              placeholder="Company, domain or primary email"
              onChange={(event) => changeQuery(event.currentTarget.value)}
            />
          </div>

          <div className="list-toolbar">
            <p className="muted" role="status" aria-live="polite">
              {isLoading
                ? 'Loading recipients…'
                : `Showing ${range.from}–${range.to} of ${queue.totalItems} ${
                    queue.totalItems === 1 ? 'company' : 'companies'
                  }`}
            </p>
            {hasSearch && (
              <button
                type="button"
                className="button secondary small"
                onClick={() => changeQuery('')}
              >
                Clear search
              </button>
            )}
          </div>

          {error !== null && (
            <>
              <p className="form-error" role="alert">
                {error}
              </p>
              <div className="actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={retry}
                >
                  Try again
                </button>
              </div>
            </>
          )}

          {queue.items.length === 0 ? (
            <p className="muted">
              {hasSearch
                ? 'No recipients match this search.'
                : 'The published result has no retained companies with usable email addresses.'}
            </p>
          ) : (
            <ul className="contact-list recipient-queue-list">
              {queue.items.map((item) => {
                const suppression = recipientSuppressionState(
                  suppressionRows,
                  item,
                );
                const removable = suppression.removableDomainSuppression;
                const checkItem = checkItems.get(item.id);

                return (
                  <li key={item.id} className="contact-row recipient-queue-row">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="contact-company">
                          {recipientDisplayName(item.companyName, item.domain)}
                        </p>
                        <a
                          className="muted"
                          href={`https://${item.domain}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {item.domain}
                        </a>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`status ${RECIPIENT_STATUS_TONES[item.status]}`}
                        >
                          <span className="dot" aria-hidden="true" />
                          {RECIPIENT_STATUS_LABELS[item.status]}
                        </span>
                        {suppression.suppressed && (
                          <span className="status muted">
                            <span className="dot" aria-hidden="true" />
                            Suppressed
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      {item.effectiveEmail !== null &&
                      item.effectiveEmail !== item.primaryEmail ? (
                        <>
                          <p className="company-subtitle">Prepared address</p>
                          <p>{item.primaryEmail}</p>
                          <p className="company-subtitle">
                            Effective delivery address
                          </p>
                          <p>{item.effectiveEmail}</p>
                          <p className="hint">
                            {item.effectiveEmailSource === null
                              ? 'Policy-selected delivery address.'
                              : EFFECTIVE_EMAIL_SOURCE_LABELS[
                                  item.effectiveEmailSource
                                ]}
                            . Used for SMTP and delivery history when policy v2
                            is active.
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="company-subtitle">Primary email</p>
                          <p>{item.primaryEmail}</p>
                        </>
                      )}
                      {item.effectiveEmail === null && (
                        <p className="hint">
                          No verified delivery address is available for this
                          recipient.
                        </p>
                      )}
                      <p className="hint">
                        {
                          RECIPIENT_SELECTION_REASON_LABELS[
                            item.selectionReason
                          ]
                        }
                      </p>
                      {item.status === 'SKIPPED' &&
                        item.skipReason !== null && (
                          <p className="hint">
                            Skipped —{' '}
                            {RECIPIENT_SKIP_REASON_LABELS[item.skipReason]}.
                          </p>
                        )}
                      {currentCheck !== null && (
                        <p className="hint recipient-check-result">
                          Recipient check:{' '}
                          {checkItem === undefined
                            ? 'not checked.'
                            : `${
                                RECIPIENT_CHECK_CATEGORY_LABELS[
                                  checkItem.category
                                ]
                              } — ${recipientCheckItemDetail(checkItem)}`}
                        </p>
                      )}
                      {RECIPIENT_STATUS_HINTS[item.status] !== undefined && (
                        <p className="hint">
                          {RECIPIENT_STATUS_HINTS[item.status]}
                        </p>
                      )}
                    </div>

                    <div className="actions recipient-queue-actions">
                      {removable !== null ? (
                        <button
                          type="button"
                          className="button small secondary"
                          disabled={removingSuppressionId !== null}
                          aria-busy={removingSuppressionId === removable.id}
                          onClick={() => {
                            void unsuppressCompany(removable);
                          }}
                        >
                          {removingSuppressionId === removable.id
                            ? 'Unsuppressing…'
                            : 'Unsuppress'}
                        </button>
                      ) : suppression.suppressed ? (
                        <p className="hint">
                          Suppressed independently; manage the entry in
                          Settings.
                        </p>
                      ) : (
                        <button
                          type="button"
                          className="button small secondary"
                          disabled={suppressingDomain !== null}
                          aria-busy={suppressingDomain === item.domain}
                          onClick={() => {
                            void suppressCompany(item.domain);
                          }}
                        >
                          {suppressingDomain === item.domain
                            ? 'Suppressing…'
                            : 'Suppress company domain'}
                        </button>
                      )}
                    </div>

                    {item.alternativeEmails.length > 0 && (
                      <details className="stage05-details">
                        <summary>
                          {item.alternativeEmails.length}{' '}
                          {item.alternativeEmails.length === 1
                            ? 'alternative contact'
                            : 'alternative contacts'}
                        </summary>

                        <ul className="contact-values">
                          {item.alternativeEmails.map((email) => (
                            <li key={email} className="contact-value">
                              {email}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {range.pageCount > 1 && (
            <nav className="pagination" aria-label="Recipient pages">
              <button
                type="button"
                className="button secondary small"
                disabled={!canGoPrevious}
                onClick={() => setPage(queue.page - 1)}
              >
                Previous page
              </button>
              <span className="muted">
                Page {queue.page} of {range.pageCount}
              </span>
              <button
                type="button"
                className="button secondary small"
                disabled={!canGoNext}
                onClick={() => setPage(queue.page + 1)}
              >
                Next page
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
