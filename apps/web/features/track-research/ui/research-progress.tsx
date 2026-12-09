'use client';

import type { ResearchResponse, ResearchResultView } from '@/entities/research';

import { formatDuration, useElapsed } from '../model/elapsed';

type ResearchProgressProps = {
  research: ResearchResponse;
  result: ResearchResultView;
};

/**
 * Factual progress for a Research V2 run.
 *
 * Only persisted facts are shown: the status, the number of completed web
 * searches and the measured elapsed time. There is no percentage, ETA or
 * assumed total. Historical runs are unchanged and render nothing here.
 */
export function ResearchProgress({ research, result }: ResearchProgressProps) {
  const isRunning = research.status === 'RUNNING';
  const elapsed = useElapsed(
    research.createdAt,
    isRunning && research.commercialContext !== '',
  );

  if (research.commercialContext === '') {
    return null;
  }

  const stats = result.stats;
  const searches = stats?.searchCount ?? research.searchCount;

  const updatedAt = Date.parse(research.updatedAt);
  const createdAt = Date.parse(research.createdAt);
  const fallbackDuration =
    Number.isNaN(updatedAt) || Number.isNaN(createdAt)
      ? null
      : Math.max(0, updatedAt - createdAt);
  const terminalDuration =
    research.status === 'COMPLETED' ||
    research.status === 'FAILED' ||
    research.status === 'INTERRUPTED'
      ? (stats?.durationMs ?? fallbackDuration)
      : null;

  if (research.status === 'QUEUED') {
    return (
      <p className="muted research-progress">Queued — 0 searches completed.</p>
    );
  }

  if (isRunning) {
    return (
      <p className="muted research-progress">
        {searches} search{searches === 1 ? '' : 'es'} completed · elapsed{' '}
        {elapsed === null ? '—' : formatDuration(elapsed)}
      </p>
    );
  }

  if (research.status === 'COMPLETED') {
    return (
      <p className="muted research-progress">
        {searches} search{searches === 1 ? '' : 'es'} completed
        {terminalDuration === null
          ? ''
          : ` · duration ${formatDuration(terminalDuration)}`}
      </p>
    );
  }

  return (
    <p className="muted research-progress">
      {searches} search{searches === 1 ? '' : 'es'} completed
      {terminalDuration === null
        ? ''
        : ` · elapsed ${formatDuration(terminalDuration)}`}
    </p>
  );
}
