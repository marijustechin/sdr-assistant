'use client';

import {
  useActionState,
  useEffect,
  useState,
  useTransition,
  type FormEvent,
} from 'react';

import type {
  FirstContactState,
  FirstContactStateData,
  FirstContactStatus,
} from '@/entities/research/client';
import { formatDateTime } from '@/shared/lib/format';
import { toast } from '@/shared/lib/toast';

import {
  cancelFirstContactAction,
  pauseFirstContactAction,
  resumeFirstContactAction,
} from '../api/first-contact-control-actions';
import {
  startFirstContactAction,
  type StartFirstContactResult,
} from '../api/start-first-contact-action';
import {
  estimatedCompletion,
  executionFailureLabel,
  FIRST_CONTACT_INTERVAL_DEFAULT,
  FIRST_CONTACT_INTERVAL_MAX,
  FIRST_CONTACT_INTERVAL_MIN,
  FIRST_CONTACT_STATUS_LABELS,
  FIRST_CONTACT_STATUS_TONES,
  isFirstContactActive,
  isFirstContactTerminal,
  parseStartFormInput,
  pendingRecipients,
  stateBlockingReasons,
  totalRecipients,
} from '../model/first-contact';

const INITIAL_START_STATE: StartFirstContactResult = { status: 'idle' };

const ACKNOWLEDGEMENT =
  'I acknowledge that prior contact outside the synchronized mailboxes cannot be detected. Absence of evidence is not proof that a company was never contacted.';

type FirstContactPanelProps = {
  readonly researchId: string;
  readonly data: FirstContactStateData;
  readonly isPolling: boolean;
  readonly errorMessage: string | null;
  readonly onRefresh: () => void;
  readonly onApply: (state: FirstContactState) => void;
  readonly onOpenSettings: () => void;
};

function FirstContactStatusBadge({ status }: { status: FirstContactStatus }) {
  return (
    <span className={`status ${FIRST_CONTACT_STATUS_TONES[status]}`}>
      <span className="dot" aria-hidden="true" />
      {FIRST_CONTACT_STATUS_LABELS[status]}
    </span>
  );
}

export function FirstContactPanel({
  researchId,
  data,
  isPolling,
  errorMessage,
  onRefresh,
  onApply,
  onOpenSettings,
}: FirstContactPanelProps) {
  if (data.state === 'error') {
    return (
      <section className="card">
        <div className="card-header">
          <div>
            <h2>First contact</h2>
            <p className="muted">Sending execution</p>
          </div>
        </div>
        <p className="form-error" role="alert">
          Could not load the first-contact state.
        </p>
        <p className="hint">{data.message}</p>
        <div className="actions">
          <button
            type="button"
            className="button secondary"
            onClick={onRefresh}
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  const firstContactState = data.firstContact;
  const execution = firstContactState.execution;
  const active = execution !== null && isFirstContactActive(execution.status);
  const terminal =
    execution !== null && isFirstContactTerminal(execution.status);
  const blockers = stateBlockingReasons(firstContactState);
  const total = totalRecipients(firstContactState.counts);
  const pending = pendingRecipients(firstContactState.counts);
  const estimated = estimatedCompletion(execution, firstContactState.counts);
  const failure = executionFailureLabel(execution?.failureCode ?? null);
  const account = firstContactState.readiness.account;
  const coverage = firstContactState.coverage;
  const snapshot = execution?.coverageSnapshot ?? null;

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>First contact</h2>
          <p className="muted">
            One initial email per company, sent at the configured interval.
          </p>
        </div>
        {execution !== null && (
          <FirstContactStatusBadge status={execution.status} />
        )}
      </div>

      <dl className="first-contact-facts">
        <div>
          <dt>Assigned email account</dt>
          <dd>{account === null ? 'Not assigned' : account.emailAddress}</dd>
        </div>
        <div>
          <dt>SMTP verification</dt>
          <dd>
            {account === null
              ? '—'
              : account.smtpVerificationStatus === 'VERIFIED'
                ? 'Verified'
                : account.smtpVerificationStatus === 'FAILED'
                  ? 'Failed'
                  : 'Not tested'}
          </dd>
        </div>
        <div>
          <dt>Initial email</dt>
          <dd>
            {firstContactState.readiness.initialEmailConfigured
              ? 'Saved'
              : 'Not saved'}
          </dd>
        </div>
        <div>
          <dt>Recipients</dt>
          <dd>{firstContactState.readiness.recipientCount}</dd>
        </div>
        <div>
          <dt>History coverage</dt>
          <dd>
            {coverage === null
              ? 'Unavailable'
              : coverage.complete
                ? `${coverage.accounts.length} mailbox${coverage.accounts.length === 1 ? '' : 'es'}, Sent complete`
                : 'Incomplete'}
          </dd>
        </div>
        <div>
          <dt>Suppressed entries</dt>
          <dd>{firstContactState.suppressionCount}</dd>
        </div>
      </dl>

      {blockers.length > 0 && (
        <div className="mt-4">
          <p className="hint">Blocking readiness conditions</p>
          <ul className="hint">
            {blockers.map((blocker) => (
              <li key={blocker.code}>{blocker.label}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="hint">
        Only synchronized mailboxes are checked. A company contacted elsewhere
        or before the synchronized history is not detected; use the global
        suppression list for known exceptions.
      </p>

      {execution !== null && (
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="preview-heading">Execution</h3>

          <p className="muted">
            {execution.status === 'SCHEDULED' &&
              `Starts ${formatDateTime(execution.scheduledAt)}`}
            {execution.status === 'PREFLIGHT' &&
              'Checking mailbox history and building the eligibility batch…'}
            {execution.status === 'RUNNING' &&
              `Started ${formatDateTime(execution.startedAt ?? execution.scheduledAt)}`}
            {execution.status === 'PAUSED' && 'Paused. No new email is sent.'}
            {execution.status === 'COMPLETED' &&
              `Completed ${formatDateTime(
                execution.completedAt ?? execution.scheduledAt,
              )}`}
            {execution.status === 'CANCELLED' &&
              `Cancelled ${formatDateTime(
                execution.stoppedAt ?? execution.scheduledAt,
              )}`}
            {execution.status === 'FAILED' && 'The execution stopped.'}
          </p>

          {isPolling && (
            <p className="hint" role="status" aria-live="polite">
              Updating execution state…
            </p>
          )}

          {execution.status === 'RUNNING' && execution.failureCode !== null && (
            <p className="form-error" role="alert">
              {failure ?? execution.failureCode}
            </p>
          )}

          {terminal && execution.status === 'FAILED' && (
            <p className="form-error" role="alert">
              {failure ?? 'The execution failed.'}
            </p>
          )}

          <dl className="first-contact-counts">
            <div>
              <dt>Total</dt>
              <dd>{total}</dd>
            </div>
            <div>
              <dt>Pending</dt>
              <dd>{pending}</dd>
            </div>
            <div>
              <dt>Sent</dt>
              <dd>{firstContactState.counts.SENT}</dd>
            </div>
            <div>
              <dt>Skipped</dt>
              <dd>{firstContactState.counts.SKIPPED}</dd>
            </div>
            <div>
              <dt>Failed</dt>
              <dd>{firstContactState.counts.FAILED}</dd>
            </div>
            <div>
              <dt>Uncertain</dt>
              <dd>{firstContactState.counts.UNCERTAIN}</dd>
            </div>
          </dl>

          <p className="hint">
            Sent means the mail server accepted the message; confirmed delivery
            is not available. Uncertain is not success: the message may or may
            not have been delivered and is never retried automatically.
          </p>

          <div className="flex flex-wrap gap-x-8 gap-y-2">
            <p className="hint">
              Next email:{' '}
              {execution.nextSendAt === null
                ? '—'
                : formatDateTime(execution.nextSendAt)}
            </p>
            <p className="hint">
              Estimated completion:{' '}
              {estimated === null ? '—' : formatDateTime(estimated)}
            </p>
            <p className="hint">Interval: {execution.intervalMinutes} min</p>
          </div>

          {terminal && (
            <p className="hint">
              Historical recipient results remain available in the prepared
              queue below.
            </p>
          )}

          {active && (
            <ExecutionControls
              researchId={researchId}
              status={execution.status}
              onApply={onApply}
            />
          )}

          {snapshot !== null && (
            <details className="stage05-details mt-4">
              <summary>Recorded history coverage</summary>
              <p className="hint">
                {snapshot.messageCount ?? 0} messages ·{' '}
                {snapshot.threadCount ?? 0} threads ·{' '}
                {snapshot.outboundCount ?? 0} outbound ·{' '}
                {snapshot.inboundCount ?? 0} inbound ·{' '}
                {snapshot.firstMessageAt === null ||
                snapshot.lastMessageAt === null
                  ? 'no date range'
                  : `${formatDateTime(
                      snapshot.firstMessageAt,
                    )} – ${formatDateTime(snapshot.lastMessageAt)}`}
              </p>
              <ul className="hint">
                {[...new Set(snapshot.limitations)].map((limitation) => (
                  <li key={limitation}>{limitation}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {!active && (
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="preview-heading">
            {terminal ? 'Start again' : 'Start first contact'}
          </h3>
          <StartFirstContactForm
            researchId={researchId}
            disabled={blockers.length > 0}
            onStarted={onApply}
          />
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="button small secondary"
          onClick={onOpenSettings}
        >
          Open email composition
        </button>
        {errorMessage !== null && (
          <span className="form-error" role="alert">
            {errorMessage}
          </span>
        )}
      </div>
    </section>
  );
}

function ExecutionControls({
  researchId,
  status,
  onApply,
}: {
  readonly researchId: string;
  readonly status: FirstContactStatus;
  readonly onApply: (state: FirstContactState) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [confirmCancel, setConfirmCancel] = useState(false);

  function run(kind: 'pause' | 'resume' | 'cancel'): void {
    startTransition(async () => {
      const result =
        kind === 'pause'
          ? await pauseFirstContactAction(researchId)
          : kind === 'resume'
            ? await resumeFirstContactAction(researchId)
            : await cancelFirstContactAction(researchId);

      if (!result.ok) {
        toast.error('Could not update the execution', {
          description: result.message,
        });
        return;
      }

      onApply(result.state);
      setConfirmCancel(false);
      toast.success(
        kind === 'pause'
          ? 'Execution paused'
          : kind === 'resume'
            ? 'Execution resumed'
            : 'Execution cancelled',
      );
    });
  }

  const canPause =
    status === 'SCHEDULED' || status === 'PREFLIGHT' || status === 'RUNNING';
  const canResume = status === 'PAUSED';

  return (
    <div className="actions">
      {canPause && (
        <button
          type="button"
          className="button"
          disabled={pending}
          aria-busy={pending}
          onClick={() => run('pause')}
        >
          Pause
        </button>
      )}
      {canResume && (
        <button
          type="button"
          className="button"
          disabled={pending}
          aria-busy={pending}
          onClick={() => run('resume')}
        >
          Resume
        </button>
      )}
      {!confirmCancel ? (
        <button
          type="button"
          className="button secondary"
          disabled={pending}
          onClick={() => setConfirmCancel(true)}
        >
          Cancel execution
        </button>
      ) : (
        <>
          <button
            type="button"
            className="button"
            disabled={pending}
            aria-busy={pending}
            onClick={() => run('cancel')}
          >
            Confirm cancel
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={pending}
            onClick={() => setConfirmCancel(false)}
          >
            Keep running
          </button>
        </>
      )}
    </div>
  );
}

function StartFirstContactForm({
  researchId,
  disabled,
  onStarted,
}: {
  readonly researchId: string;
  readonly disabled: boolean;
  readonly onStarted: (state: FirstContactState) => void;
}) {
  const [state, formAction, pending] = useActionState(
    startFirstContactAction.bind(null, researchId),
    INITIAL_START_STATE,
  );
  const [mode, setMode] = useState<'NOW' | 'SCHEDULED'>('NOW');
  const [intervalMinutes, setIntervalMinutes] = useState(
    String(FIRST_CONTACT_INTERVAL_DEFAULT),
  );
  const [scheduledAt, setScheduledAt] = useState('');
  const [acknowledgeCoverage, setAcknowledgeCoverage] = useState(false);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (state.status === 'started') {
      toast.success('First-contact execution started');
      onStarted(state.state);
    } else if (state.status === 'error') {
      toast.error('Could not start first contact', {
        description: state.message,
      });
    }
  }, [state, onStarted]);

  const fieldErrors =
    state.status === 'error'
      ? { ...localErrors, ...(state.fieldErrors ?? {}) }
      : localErrors;

  function clearError(field: string): void {
    setLocalErrors((current) => {
      if (current[field] === undefined) return current;

      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    const parsed = parseStartFormInput({
      mode,
      intervalMinutes,
      scheduledAt,
      acknowledgeCoverage,
    });

    if (!parsed.ok) {
      event.preventDefault();
      setLocalErrors(parsed.fieldErrors);
      toast.error('Check the first-contact form', {
        description: parsed.message,
      });
      return;
    }

    setLocalErrors({});
  }

  return (
    <form
      action={formAction}
      className="form first-contact-form"
      noValidate
      aria-busy={pending}
      onSubmit={handleSubmit}
    >
      <fieldset
        className="field first-contact-mode"
        disabled={disabled || pending}
      >
        <legend>Start</legend>
        <label className="first-contact-option">
          <input
            type="radio"
            name="mode"
            value="NOW"
            checked={mode === 'NOW'}
            onChange={() => {
              setMode('NOW');
              clearError('mode');
            }}
          />
          Start now
        </label>
        <label className="first-contact-option">
          <input
            type="radio"
            name="mode"
            value="SCHEDULED"
            checked={mode === 'SCHEDULED'}
            onChange={() => {
              setMode('SCHEDULED');
              clearError('mode');
            }}
          />
          Schedule for a specific date and time
        </label>
        {fieldErrors['mode'] !== undefined && (
          <p className="field-error">{fieldErrors['mode']}</p>
        )}
      </fieldset>

      <div className="field first-contact-compact-field">
        <label htmlFor="first-contact-interval">
          Sending interval (minutes)
        </label>
        <input
          id="first-contact-interval"
          name="intervalMinutes"
          type="number"
          inputMode="numeric"
          className="first-contact-interval"
          min={FIRST_CONTACT_INTERVAL_MIN}
          max={FIRST_CONTACT_INTERVAL_MAX}
          step={1}
          value={intervalMinutes}
          disabled={disabled || pending}
          onChange={(event) => {
            setIntervalMinutes(event.currentTarget.value);
            clearError('intervalMinutes');
          }}
        />
        <p className="hint">
          One email per interval, between {FIRST_CONTACT_INTERVAL_MIN} and{' '}
          {FIRST_CONTACT_INTERVAL_MAX} minutes. Default{' '}
          {FIRST_CONTACT_INTERVAL_DEFAULT}.
        </p>
        {fieldErrors['intervalMinutes'] !== undefined && (
          <p className="field-error">{fieldErrors['intervalMinutes']}</p>
        )}
      </div>

      {mode === 'SCHEDULED' && (
        <div className="field first-contact-compact-field">
          <label htmlFor="first-contact-scheduled-at">
            Start date and time (Europe/Vilnius)
          </label>
          <input
            id="first-contact-scheduled-at"
            name="scheduledAt"
            type="text"
            className="first-contact-schedule"
            placeholder="2026-12-01 07:00"
            pattern="[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}"
            maxLength={16}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={scheduledAt}
            disabled={disabled || pending}
            onChange={(event) => {
              setScheduledAt(event.currentTarget.value);
              clearError('scheduledAt');
            }}
          />
          <p className="hint">
            Use YYYY-MM-DD HH:mm (for example 2026-12-01 07:00), interpreted as
            Europe/Vilnius time and stored as a UTC instant.
          </p>
          {fieldErrors['scheduledAt'] !== undefined && (
            <p className="field-error">{fieldErrors['scheduledAt']}</p>
          )}
        </div>
      )}

      <div className="field first-contact-ack-field">
        <label className="first-contact-ack">
          <input
            type="checkbox"
            name="acknowledgeCoverage"
            checked={acknowledgeCoverage}
            disabled={disabled || pending}
            onChange={(event) => {
              setAcknowledgeCoverage(event.currentTarget.checked);
              clearError('acknowledgeCoverage');
            }}
          />
          <span>{ACKNOWLEDGEMENT}</span>
        </label>
        {fieldErrors['acknowledgeCoverage'] !== undefined && (
          <p className="field-error">{fieldErrors['acknowledgeCoverage']}</p>
        )}
      </div>

      {state.status === 'error' && state.fieldErrors === undefined && (
        <p className="form-error" role="alert">
          {state.message}
        </p>
      )}

      {disabled && (
        <p className="hint">
          Resolve the blocking readiness conditions before starting. The
          approved sending policy is required; none is configured in this
          deployment.
        </p>
      )}

      <div className="actions">
        <button
          type="submit"
          className="button"
          disabled={disabled || pending || !acknowledgeCoverage}
          aria-busy={pending}
        >
          {pending
            ? 'Starting…'
            : mode === 'NOW'
              ? 'Start first contact'
              : 'Schedule first contact'}
        </button>
      </div>
    </form>
  );
}
