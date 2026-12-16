'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';

import type {
  ContactDiscoveryRerunState,
  Stage05Result,
  Stage05Address,
  Stage05Email,
  Stage05Phone,
  Stage05Registration,
  Stage05Run,
} from '@/entities/research/client';
import { toast } from '@/shared/lib/toast';

import { rerunContactDiscoveryAction } from '../api/rerun-contact-discovery-action';
import { resumeContactDiscoveryAction } from '../api/resume-contact-discovery-action';
import {
  buildStage05Rows,
  filterStage05Rows,
  stage05Page,
  stage05ReasonLabel,
  stage05SourceUrls,
  stage05Totals,
  type Stage05CompanyRow,
} from '../model/stage05-browser';
import type { Stage05ContactsState } from '../model/use-stage05-contacts';
import { SourceLink } from './source-link';

const PAGE_SIZE = 20;

function sourceLabel(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`;
  } catch {
    return url;
  }
}

function EmailList({ emails }: { emails: readonly Stage05Email[] }) {
  if (emails.length === 0) {
    return <p className="hint">No usable email recorded.</p>;
  }

  return (
    <ul className="contact-values">
      {emails.map((email) => (
        <li key={email.value} className="contact-value">
          <span>{email.value}</span>
          {email.employeeName !== null && email.employeeName !== undefined && (
            <span className="hint">
              {' '}
              · {email.employeeName}
              {email.employeePosition ? `, ${email.employeePosition}` : ''}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function PartnerContacts({ emails }: { emails: readonly Stage05Email[] }) {
  if (emails.length === 0) return null;

  return (
    <div className="partner-contacts">
      <p className="company-subtitle">Partner / distributor contacts</p>
      <p className="hint">
        These are not company communication-ready addresses.
      </p>
      <EmailList emails={emails} />
    </div>
  );
}

function PhoneList({ phones }: { phones: readonly Stage05Phone[] }) {
  if (phones.length === 0) {
    return <p className="hint">No telephone number recorded.</p>;
  }

  return (
    <ul className="contact-values">
      {phones.map((phone) => (
        <li key={phone.normalized} className="contact-value">
          <span>{phone.originalValues[0] ?? phone.normalized}</span>
          {phone.originalValues[0] !== undefined &&
            phone.originalValues[0] !== phone.normalized && (
              <span className="hint"> · {phone.normalized}</span>
            )}
          {phone.countries.length > 0 && (
            <span className="hint"> · {phone.countries.join(', ')}</span>
          )}
          {phone.local === true && <span className="hint"> · local</span>}
          {phone.reliableForeign === true && (
            <span className="hint"> · foreign</span>
          )}
          {phone.ambiguous === true && (
            <span className="hint"> · country ambiguous</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function AddressList({ addresses }: { addresses: readonly Stage05Address[] }) {
  if (addresses.length === 0) {
    return <p className="hint">No business address recorded.</p>;
  }

  return (
    <ul className="contact-values">
      {addresses.map((address) => (
        <li key={address.value} className="contact-value">
          <span>{address.value}</span>
          {address.structured?.addressCountry !== undefined && (
            <span className="hint"> · {address.structured.addressCountry}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function RegistrationList({
  registrations,
}: {
  registrations: readonly Stage05Registration[];
}) {
  if (registrations.length === 0) {
    return <p className="hint">No registration identifier recorded.</p>;
  }

  return (
    <ul className="contact-values">
      {registrations.map((registration) => (
        <li
          key={`${registration.kind}-${registration.value}`}
          className="contact-value"
        >
          <span>{registration.value}</span>
          <span className="hint"> · {registration.kind}</span>
        </li>
      ))}
    </ul>
  );
}

function CompanyDetails({ row }: { row: Stage05CompanyRow }) {
  const sources = [
    ...new Map(
      stage05SourceUrls(row).map((url) => [sourceLabel(url), url]),
    ).values(),
  ];

  return (
    <details className="stage05-details">
      <summary>Phones, addresses, identifiers and sources</summary>
      <div className="stage05-detail-grid">
        <div>
          <p className="company-subtitle">Telephone numbers</p>
          <PhoneList phones={row.contact?.phones ?? []} />
        </div>
        <div>
          <p className="company-subtitle">Business addresses</p>
          <AddressList addresses={row.contact?.addresses ?? []} />
        </div>
        <div>
          <p className="company-subtitle">Registration identifiers</p>
          <RegistrationList
            registrations={row.contact?.registrationIdentifiers ?? []}
          />
        </div>
      </div>

      <div>
        <p className="company-subtitle">Contact source links</p>
        {sources.length === 0 ? (
          <p className="hint">No source link recorded.</p>
        ) : (
          <ul className="source-list">
            {sources.map((url) => (
              <li key={url}>
                <SourceLink url={url} label={sourceLabel(url)} />
              </li>
            ))}
          </ul>
        )}
      </div>

      <PartnerContacts emails={row.partnerEmails} />
    </details>
  );
}

function ContactsResults({
  retained,
  excluded,
}: {
  retained: readonly Stage05Result[];
  excluded: readonly Stage05Result[];
}) {
  const id = useId();
  const [view, setView] = useState<'retained' | 'excluded'>('retained');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const totals = useMemo(
    () => stage05Totals(retained, excluded),
    [retained, excluded],
  );
  const rows = useMemo(
    () => buildStage05Rows(view === 'retained' ? retained : excluded),
    [view, retained, excluded],
  );
  const filtered = useMemo(() => filterStage05Rows(rows, query), [rows, query]);
  const pageData = stage05Page(filtered, page, PAGE_SIZE);

  function changeView(next: 'retained' | 'excluded'): void {
    setView(next);
    setPage(1);
  }

  return (
    <>
      <dl className="contact-totals">
        <div>
          <dt>Retained companies</dt>
          <dd>{totals.retained}</dd>
        </div>
        <div>
          <dt>Usable email addresses</dt>
          <dd>{totals.usableEmails}</dd>
        </div>
        <div>
          <dt>Excluded companies</dt>
          <dd>{totals.excluded}</dd>
        </div>
      </dl>

      <div className="segmented-control" role="group" aria-label="Company view">
        <button
          type="button"
          className={`button small ${view === 'retained' ? '' : 'secondary'}`}
          aria-pressed={view === 'retained'}
          onClick={() => changeView('retained')}
        >
          Retained companies ({totals.retained})
        </button>
        <button
          type="button"
          className={`button small ${view === 'excluded' ? '' : 'secondary'}`}
          aria-pressed={view === 'excluded'}
          onClick={() => changeView('excluded')}
        >
          Excluded companies ({totals.excluded})
        </button>
      </div>

      <div className="field filter-search stage05-search">
        <label htmlFor={`${id}-search`}>Search contacts</label>
        <input
          id={`${id}-search`}
          type="search"
          value={query}
          placeholder="Company, domain or email"
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
      </div>

      <div className="list-toolbar">
        <p className="muted" role="status" aria-live="polite">
          Showing {pageData.from}–{pageData.to} of {pageData.total}{' '}
          {view === 'retained' ? 'retained companies' : 'excluded companies'}
        </p>
        {query.trim() !== '' && (
          <button
            type="button"
            className="button secondary small"
            onClick={() => {
              setQuery('');
              setPage(1);
            }}
          >
            Clear search
          </button>
        )}
      </div>

      {pageData.items.length === 0 ? (
        <p className="muted">
          {rows.length === 0
            ? view === 'retained'
              ? 'No retained companies are present in the published result.'
              : 'No excluded companies are present in the published result.'
            : 'No companies match this search.'}
        </p>
      ) : view === 'retained' ? (
        <ul className="contact-list stage05-company-list">
          {pageData.items.map((row) => (
            <li key={row.result.id} className="contact-row stage05-company">
              <div className="stage05-company-heading">
                <div>
                  <p className="contact-company">{row.displayName}</p>
                  {/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(row.domain) ? (
                    <a
                      className="muted"
                      href={`https://${row.domain}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {row.domain}
                    </a>
                  ) : (
                    <p className="muted">No official website</p>
                  )}
                </div>
                <span className="hint">
                  {row.usableEmails.length}{' '}
                  {row.usableEmails.length === 1 ? 'email' : 'emails'}
                </span>
              </div>

              {row.result.contactStatus === 'NO_VERIFIED_CONTACT' && (
                <p className="muted">
                  Commercially qualified — no verified commercial contact.
                </p>
              )}
              {row.result.operationalStatus === 'TECHNICAL_FAILURE' && (
                <p className="muted">
                  Contact discovery failed; the commercial qualification is
                  retained.
                </p>
              )}

              <div>
                <p className="company-subtitle">Usable email addresses</p>
                <EmailList emails={row.usableEmails} />
              </div>

              <CompanyDetails row={row} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="contact-list stage05-excluded-list">
          {pageData.items.map((row) => (
            <li key={row.result.id} className="contact-row">
              <div>
                <p className="contact-company">{row.displayName}</p>
                <p className="muted">{row.domain}</p>
              </div>
              <p>
                <span className="company-subtitle">Exclusion reason</span>{' '}
                {stage05ReasonLabel(row.result.primaryExclusionReason)}
              </p>
            </li>
          ))}
        </ul>
      )}

      {pageData.pageCount > 1 && (
        <nav className="pagination" aria-label="Contact pages">
          <button
            type="button"
            className="button secondary small"
            disabled={pageData.page === 1}
            onClick={() => setPage(pageData.page - 1)}
          >
            Previous page
          </button>
          <span className="muted">
            Page {pageData.page} of {pageData.pageCount}
          </span>
          <button
            type="button"
            className="button secondary small"
            disabled={pageData.page === pageData.pageCount}
            onClick={() => setPage(pageData.page + 1)}
          >
            Next page
          </button>
        </nav>
      )}
    </>
  );
}

const RERUN_BLOCKING_LABELS: Record<string, string> = {
  RESEARCH_NOT_COMPLETED: 'The research has not completed.',
  RESEARCH_CANDIDATES_INVALID:
    'The research does not contain valid Contact Discovery candidates.',
  PUBLISHED_RUN_MISSING: 'No published Contact Discovery run exists yet.',
  CONTACT_DISCOVERY_ACTIVE: 'A Contact Discovery run is already in progress.',
  FIRST_CONTACT_EXISTS:
    'Communication has started for this research, so Contact Discovery can no longer be rerun.',
};

function rerunBlockingLabel(reason: string): string {
  return RERUN_BLOCKING_LABELS[reason] ?? reason;
}

function newRerunIdempotencyKey(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function formatWaitDuration(ms: number): string {
  if (ms < 1_000) return `${ms} ms`;
  return `${Math.round(ms / 1_000)} s`;
}

function providerFailureSummary(usage: Record<string, number>): string {
  const entries: ReadonlyArray<readonly [string, string]> = [
    ['firecrawlRateLimitFailures', 'rate limit'],
    ['firecrawlAuthenticationFailures', 'authentication'],
    ['firecrawlCreditFailures', 'credits'],
    ['firecrawlTimeoutFailures', 'timeout'],
    ['firecrawlNetworkFailures', 'network'],
    ['firecrawlPermanentFailures', 'permanent'],
    ['firecrawlValidationFailures', 'validation'],
  ];
  const parts = entries.flatMap(([key, label]) => {
    const count = usage[key] ?? 0;
    return count > 0 ? [`${count} ${label}`] : [];
  });

  return parts.length === 0
    ? 'no final provider failures'
    : `provider failures: ${parts.join(', ')}`;
}

function FirecrawlDiagnosticsLine({ run }: { run: Stage05Run }) {
  const usage = run.usage;
  if (usage === undefined) return null;

  const requests = usage.firecrawlRequests ?? 0;
  if (requests === 0) return null;

  const rateLimits = usage.firecrawlRateLimitResponses ?? 0;
  const retries = usage.firecrawlRetries ?? 0;
  const recovered = usage.firecrawlRecoveredRequests ?? 0;
  const waited = usage.firecrawlWaitMs ?? 0;

  return (
    <p className="hint">
      Firecrawl: {requests} requests, {rateLimits} rate-limit responses,{' '}
      {retries} retries, {recovered} recovered; waited{' '}
      {formatWaitDuration(waited)}; {providerFailureSummary(usage)}.
    </p>
  );
}

function ProviderWaitNotice({ cooldownUntil }: { cooldownUntil: number }) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const update = (): void => {
      setNow(Date.now());
    };
    update();
    const timer = setInterval(update, 1_000);
    return () => clearInterval(timer);
  }, [cooldownUntil]);

  if (now === null) return null;
  const remainingSeconds = Math.ceil((cooldownUntil - now) / 1_000);
  if (remainingSeconds <= 0) return null;

  return (
    <p className="hint" role="status" aria-live="polite">
      Waiting for Firecrawl rate limit reset. Retrying automatically in{' '}
      {remainingSeconds} seconds.
    </p>
  );
}

function ResumeControl({
  researchId,
  runId,
  onStarted,
}: {
  researchId: string;
  runId: string;
  onStarted: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);

  function resume(): void {
    if (pending || inFlight.current) return;

    inFlight.current = true;
    startTransition(async () => {
      const result = await resumeContactDiscoveryAction(researchId, runId);
      inFlight.current = false;

      if (!result.ok) {
        toast.error('Could not resume Contact Discovery', {
          description: result.message,
        });
        onStarted();
        return;
      }

      toast.success('Contact Discovery resume started');
      onStarted();
    });
  }

  return (
    <div className="actions">
      <button
        type="button"
        className="button"
        disabled={pending}
        aria-busy={pending}
        onClick={resume}
      >
        {pending ? 'Resuming…' : 'Resume processing'}
      </button>
    </div>
  );
}

function RerunControl({
  researchId,
  rerun,
  onStarted,
}: {
  researchId: string;
  rerun: ContactDiscoveryRerunState;
  onStarted: () => void;
}) {
  const id = useId();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const blocked = !rerun.eligible;

  useEffect(() => {
    if (!confirmOpen) return;

    cancelRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !pending) {
        setConfirmOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmOpen, pending]);

  function confirm(): void {
    if (blocked || pending || inFlight.current) return;

    inFlight.current = true;
    startTransition(async () => {
      const result = await rerunContactDiscoveryAction(
        researchId,
        newRerunIdempotencyKey(),
      );
      inFlight.current = false;

      if (!result.ok) {
        toast.error('Could not start Contact Discovery again', {
          description: result.message,
        });
        return;
      }

      setConfirmOpen(false);
      toast.success('Contact Discovery rerun started');
      onStarted();
    });
  }

  return (
    <>
      <button
        type="button"
        className="button small"
        disabled={blocked || pending}
        aria-busy={pending}
        aria-haspopup="dialog"
        onClick={() => setConfirmOpen(true)}
      >
        Run Contact Discovery again
      </button>
      {blocked && (
        <p className="hint">
          Rerun unavailable:{' '}
          {rerun.blockingReasons.length === 0
            ? 'Contact Discovery cannot be rerun for this research.'
            : rerun.blockingReasons.map(rerunBlockingLabel).join(' ')}
        </p>
      )}
      {confirmOpen && (
        <div className="dialog-backdrop">
          <div
            className="card confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-description`}
          >
            <h3 id={`${id}-title`}>Run Contact Discovery again?</h3>
            <p id={`${id}-description`}>
              All {rerun.candidateCount} research candidates will be processed
              again. This may incur additional API costs.
            </p>
            <p>
              Existing results will remain available until the new run completes
              successfully. The prepared recipient list will then be updated.
            </p>
            <div className="actions">
              <button
                ref={cancelRef}
                type="button"
                className="button secondary"
                disabled={pending}
                onClick={() => setConfirmOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button"
                disabled={pending || blocked}
                aria-busy={pending}
                onClick={confirm}
              >
                {pending ? 'Starting…' : 'Run again'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function ResearchContacts({
  researchId,
  state,
  onRetry,
}: {
  researchId: string;
  state: Stage05ContactsState;
  onRetry: () => void;
}) {
  if (state.phase === 'loading') {
    return (
      <section className="card">
        <h2>Contacts</h2>
        <p role="status">Loading Stage 05 contact discovery…</p>
      </section>
    );
  }

  if (state.phase === 'none') {
    return (
      <section className="card">
        <h2>Contacts</h2>
        <p className="muted" role="status">
          No Stage 05 contact discovery result exists for this research.
        </p>
      </section>
    );
  }

  if (state.phase === 'error') {
    return (
      <section className="card">
        <h2>Contacts</h2>
        <p className="form-error" role="alert">
          {state.message}
        </p>
        <button type="button" className="button secondary" onClick={onRetry}>
          Try again
        </button>
      </section>
    );
  }

  const active =
    state.run.status === 'QUEUED' || state.run.status === 'RUNNING';
  const hasPublishedResults = state.publishedRun !== null;
  const statusLabel =
    state.phase === 'incomplete'
      ? 'incomplete'
      : state.run.status.toLowerCase();
  const successfulCompanies = Math.max(
    0,
    state.run.processedCount - state.run.technicalFailureCount,
  );
  const cooldownUntil = state.run.usage?.firecrawlCooldownUntil ?? 0;
  const progressPercent =
    state.run.companyCount > 0
      ? Math.min(
          100,
          Math.round((state.run.processedCount / state.run.companyCount) * 100),
        )
      : 0;

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Contacts</h2>
          <p className="muted stage05-run-line">
            Stage 05 Contact Discovery ·{' '}
            <span className="stage05-status">{statusLabel}</span>
          </p>
        </div>
        <div className="actions">
          <RerunControl
            researchId={researchId}
            rerun={state.rerun}
            onStarted={onRetry}
          />
        </div>
      </div>

      {active && (
        <div>
          <p role="status" aria-live="polite">
            Stage 05 Contact Discovery is {state.run.status.toLowerCase()}…
          </p>
          <p className="hint">
            {state.run.processedCount} of {state.run.companyCount} companies
            processed.
          </p>
          <progress
            className="w-full"
            max={Math.max(1, state.run.companyCount)}
            value={state.run.processedCount}
            aria-label="Contact Discovery progress"
          >
            {progressPercent}%
          </progress>
          {cooldownUntil > 0 && (
            <ProviderWaitNotice cooldownUntil={cooldownUntil} />
          )}
        </div>
      )}

      {state.phase === 'incomplete' && (
        <div>
          <p className="form-error" role="alert">
            Contact Discovery incomplete
          </p>
          <p className="hint">
            {successfulCompanies} companies processed successfully.{' '}
            {state.run.technicalFailureCount} companies could not be processed
            due to technical errors.
          </p>
          <p className="hint">
            Technical failures are not commercial exclusions.
          </p>
          <p className="hint">
            {hasPublishedResults
              ? 'Previous published results remain available.'
              : 'No previous published results exist; these results are not campaign-ready.'}
          </p>
          <ResumeControl
            researchId={researchId}
            runId={state.run.id}
            onStarted={onRetry}
          />
        </div>
      )}

      {state.phase === 'failed' && (
        <div>
          <p className="form-error" role="alert">
            Stage 05 Contact Discovery failed: {state.message}
          </p>
          <button type="button" className="button secondary" onClick={onRetry}>
            Check again
          </button>
        </div>
      )}

      {!active && state.phase === 'completed' && hasPublishedResults && (
        <p className="muted">Published contact discovery</p>
      )}

      {!active &&
        state.phase === 'completed' &&
        state.run.technicalFailureCount > 0 && (
          <p className="form-error" role="alert">
            This published run contains {state.run.technicalFailureCount}{' '}
            technical failures. A fresh Contact Discovery rerun is recommended.
          </p>
        )}

      {active && hasPublishedResults && (
        <p className="hint">
          Previous published results remain available until the new run
          completes. The prepared recipient queue and communication settings are
          preserved.
        </p>
      )}

      <FirecrawlDiagnosticsLine run={state.run} />

      {state.phase === 'failed' && hasPublishedResults && (
        <p className="hint">
          The previous published results, prepared recipient queue and
          communication settings were preserved.
        </p>
      )}

      {hasPublishedResults ? (
        <ContactsResults retained={state.retained} excluded={state.excluded} />
      ) : null}
    </section>
  );
}
