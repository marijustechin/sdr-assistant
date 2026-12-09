'use client';

import { useEffect, useState } from 'react';

/**
 * Elapsed wall-clock time since the actual research start.
 *
 * The initial server render has no client clock; the value becomes available
 * after mount. The interval stops for terminal statuses.
 */
export function useElapsed(startedAt: string, active: boolean): number | null {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!active) {
      return;
    }

    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1_000);

    return () => {
      clearInterval(timer);
    };
  }, [active]);

  if (!active || now === null) {
    return null;
  }

  const started = Date.parse(startedAt);

  return Number.isNaN(started) ? null : Math.max(0, now - started);
}

/** `m:ss`, or `h:mm:ss` after one hour. */
export function formatDuration(milliseconds: number): string {
  const totalSeconds = Math.floor(Math.max(0, milliseconds) / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const two = (value: number): string => String(value).padStart(2, '0');

  return hours > 0
    ? `${hours}:${two(minutes)}:${two(seconds)}`
    : `${minutes}:${two(seconds)}`;
}
