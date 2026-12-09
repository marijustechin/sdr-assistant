import { Fragment } from 'react';

import type {
  ResearchResponse,
  ResearchResultView,
  ResearchStatsView,
} from '@/entities/research';
import { PROFILING_SUMMARY_KEYS } from '@/entities/research/client';
import { formatDateTime, shortenId } from '@/shared/lib/format';

import { formatDuration } from '../model/elapsed';
import {
  PROFILING_SUMMARY_LABELS,
  resultAvailabilityMessage,
  unreadableDataMessage,
} from '../model/presentation';
import { RESEARCH_STATUS_LABELS } from './research-status-badge';

type ResearchOverviewProps = {
  research: ResearchResponse;
  result: ResearchResultView;
  productName: string;
  onOpenCompanies: () => void;
};

function ResearchStatistics({ stats }: { stats: ResearchStatsView }) {
  return (
    <section className="card">
      <h2>Research statistics</h2>
      <dl className="data-list">
        {stats.model !== null && (
          <>
            <dt>Provider model</dt>
            <dd>{stats.model}</dd>
          </>
        )}
        {stats.providerStatus !== null && (
          <>
            <dt>Provider status</dt>
            <dd>{stats.providerStatus}</dd>
          </>
        )}
        {stats.searchCount !== null && (
          <>
            <dt>Searches completed</dt>
            <dd>{stats.searchCount}</dd>
          </>
        )}
        {stats.durationMs !== null && (
          <>
            <dt>Measured duration</dt>
            <dd>{formatDuration(stats.durationMs)}</dd>
          </>
        )}
        {stats.inputTokens !== null && (
          <>
            <dt>Input tokens</dt>
            <dd>{stats.inputTokens}</dd>
          </>
        )}
        {stats.cachedInputTokens !== null && (
          <>
            <dt>Cached input tokens</dt>
            <dd>{stats.cachedInputTokens}</dd>
          </>
        )}
        {stats.outputTokens !== null && (
          <>
            <dt>Output tokens</dt>
            <dd>{stats.outputTokens}</dd>
          </>
        )}
        {stats.reasoningTokens !== null && (
          <>
            <dt>Reasoning tokens</dt>
            <dd>{stats.reasoningTokens}</dd>
          </>
        )}
        {stats.totalTokens !== null && (
          <>
            <dt>Total tokens</dt>
            <dd>{stats.totalTokens}</dd>
          </>
        )}
        {stats.responseCreatedAt !== null && (
          <>
            <dt>Provider started</dt>
            <dd>{formatDateTime(stats.responseCreatedAt)}</dd>
          </>
        )}
        {stats.responseCompletedAt !== null && (
          <>
            <dt>Provider finished</dt>
            <dd>{formatDateTime(stats.responseCompletedAt)}</dd>
          </>
        )}
      </dl>
    </section>
  );
}

export function ResearchOverview({
  research,
  result,
  productName,
  onOpenCompanies,
}: ResearchOverviewProps) {
  const unreadable = unreadableDataMessage(result);

  return (
    <>
      <section className="card">
        <h2>Research details</h2>
        <dl className="data-list">
          <dt>Product</dt>
          <dd>{productName}</dd>
          <dt>Country</dt>
          <dd>{research.country}</dd>
          {research.commercialContext !== '' && (
            <>
              <dt>Commercial category</dt>
              <dd className="prose-block">{research.commercialContext}</dd>
            </>
          )}
          <dt>Execution status</dt>
          <dd>{RESEARCH_STATUS_LABELS[research.status]}</dd>
          <dt>Created</dt>
          <dd>{formatDateTime(research.createdAt)}</dd>
          <dt>Last updated</dt>
          <dd>{formatDateTime(research.updatedAt)}</dd>
          {research.openaiResponseId !== null && (
            <>
              <dt>OpenAI response ID</dt>
              <dd title={research.openaiResponseId}>
                {shortenId(research.openaiResponseId, 18)}
              </dd>
            </>
          )}
          {research.lastHeartbeatAt !== null && (
            <>
              <dt>Last heartbeat</dt>
              <dd>{formatDateTime(research.lastHeartbeatAt)}</dd>
            </>
          )}
          {research.stage !== null && (
            <>
              <dt>Stage</dt>
              <dd>{research.stage}</dd>
            </>
          )}
          {research.error !== null && research.error !== '' && (
            <>
              <dt>Execution error</dt>
              <dd>{research.error}</dd>
            </>
          )}
          {result.completedThrough !== null && (
            <>
              <dt>Completion label</dt>
              <dd>
                {result.completedThrough}{' '}
                <span className="hint">(as stored)</span>
              </dd>
            </>
          )}
          {result.schemaVersion !== null && (
            <>
              <dt>Result schema version</dt>
              <dd>{result.schemaVersion}</dd>
            </>
          )}
          {result.resultsPerQuery !== null && (
            <>
              <dt>Query depth</dt>
              <dd>{result.resultsPerQuery}</dd>
            </>
          )}
        </dl>
      </section>

      <section className="card">
        <h2>Result availability</h2>
        <p>{resultAvailabilityMessage(result)}</p>

        {unreadable !== null && <p className="hint">{unreadable}</p>}

        {(result.state === 'profiles' || result.state === 'candidates') && (
          <div className="actions">
            <button
              type="button"
              className="button secondary small"
              onClick={onOpenCompanies}
            >
              Open companies
            </button>
          </div>
        )}
      </section>

      {result.state === 'candidates' && result.summaryText !== null && (
        <section className="card">
          <h2>Research summary</h2>
          <details className="research-summary-disclosure">
            <summary>Model research text</summary>
            <pre className="research-summary">{result.summaryText}</pre>
          </details>
        </section>
      )}

      {result.state === 'candidates' && result.stats !== null && (
        <ResearchStatistics stats={result.stats} />
      )}

      {result.state === 'candidates' && result.warnings.length > 0 && (
        <section className="card">
          <h2>Research warnings</h2>
          <ul className="hint candidate-warnings">
            {result.warnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>{warning}</li>
            ))}
          </ul>
        </section>
      )}

      {result.summary !== null && (
        <section className="card">
          <h2>Profiling summary</h2>
          <dl className="data-list">
            {PROFILING_SUMMARY_KEYS.map((key) => {
              const value = result.summary?.[key];

              if (value === undefined) {
                return null;
              }

              return (
                <Fragment key={key}>
                  <dt>{PROFILING_SUMMARY_LABELS[key]}</dt>
                  <dd>{value}</dd>
                </Fragment>
              );
            })}
          </dl>
        </section>
      )}

      {result.legacyNote !== null && (
        <section className="card">
          <h2>Stored result note</h2>
          <p className="prose-block">{result.legacyNote}</p>
        </section>
      )}
    </>
  );
}
