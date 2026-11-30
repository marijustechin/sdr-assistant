'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  fetchFirstContactState,
  type FirstContactState,
  type FirstContactStateData,
} from '@/entities/research/client';

import { isRetryableFailure } from './use-research-polling';

const POLL_INTERVAL_MS = 3_000;
const BASE_DELAY_MS = 2_000;
const MAX_DELAY_MS = 10_000;
const MAX_CONSECUTIVE_FAILURES = 8;

function isRunningStatus(status: string | null): boolean {
  return (
    status === 'SCHEDULED' || status === 'PREFLIGHT' || status === 'RUNNING'
  );
}

export type FirstContactPolling = {
  readonly data: FirstContactStateData;
  /** True while an active execution is being followed. */
  readonly isPolling: boolean;
  readonly errorMessage: string | null;
  readonly refresh: () => void;
  readonly apply: (state: FirstContactState) => void;
};

/**
 * Follows the execution state while it is scheduled, preflighting or running.
 *
 * Polling stops on `PAUSED` and every terminal state. Failures are values:
 * transport and 5xx failures retry with exponential backoff, 4xx and malformed
 * payloads stop and are shown. An action result can be applied directly with
 * `apply`, so a pause/resume/cancel does not wait for the next poll.
 */
export function useFirstContactPolling(
  researchId: string,
  initial: FirstContactStateData,
): FirstContactPolling {
  const [data, setData] = useState<FirstContactStateData>(initial);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initial.state === 'error' ? initial.message : null,
  );
  const [retryToken, setRetryToken] = useState(0);

  const status =
    data.state === 'ready'
      ? (data.firstContact.execution?.status ?? null)
      : null;
  const shouldPoll = data.state === 'error' || isRunningStatus(status);

  useEffect(() => {
    // A manual refresh must work even when the execution is idle or absent
    // (for example after a suppression mutation changes the suppression count).
    if (!shouldPoll && retryToken === 0) {
      return;
    }

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    let failures = 0;

    function schedule(delayMs: number): void {
      timer = setTimeout(() => {
        void poll();
      }, delayMs);
    }

    function scheduleRetry(): void {
      schedule(Math.min(BASE_DELAY_MS * 2 ** (failures - 1), MAX_DELAY_MS));
    }

    async function poll(): Promise<void> {
      try {
        const result = await fetchFirstContactState(
          researchId,
          controller.signal,
        );

        if (cancelled) return;

        if (!result.ok) {
          if (!isRetryableFailure(result)) {
            setErrorMessage(result.message);
            return;
          }

          failures += 1;

          if (failures >= MAX_CONSECUTIVE_FAILURES) {
            setErrorMessage(result.message);
            return;
          }

          scheduleRetry();
          return;
        }

        failures = 0;
        setErrorMessage(null);
        setData({ state: 'ready', firstContact: result.data });

        if (isRunningStatus(result.data.execution?.status ?? null)) {
          schedule(POLL_INTERVAL_MS);
        }
      } catch {
        if (cancelled || controller.signal.aborted) return;

        failures += 1;

        if (failures >= MAX_CONSECUTIVE_FAILURES) {
          setErrorMessage('Could not load the execution state.');
          return;
        }

        scheduleRetry();
      }
    }

    void poll();

    return () => {
      cancelled = true;
      controller.abort();

      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, [researchId, shouldPoll, retryToken]);

  const refresh = useCallback(() => {
    setErrorMessage(null);
    setRetryToken((token) => token + 1);
  }, []);

  const apply = useCallback((state: FirstContactState) => {
    setErrorMessage(null);
    setData({ state: 'ready', firstContact: state });
  }, []);

  return {
    data,
    isPolling: shouldPoll && errorMessage === null,
    errorMessage,
    refresh,
    apply,
  };
}
