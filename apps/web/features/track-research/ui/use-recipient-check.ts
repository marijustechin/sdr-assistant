'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  fetchRecipientCheckClient,
  type RecipientCheck,
} from '@/entities/research/client';
import { toast } from '@/shared/lib/toast';

import { checkRecipientsAction } from '../api/check-recipients-action';

/**
 * Owns the latest read-only recipient-check snapshot and its polling.
 *
 * Starting and checking recipients never creates a first-contact execution,
 * sends an email or changes recipient decisions. The hook only follows the
 * isolated check endpoint.
 */
export function useRecipientCheck(
  researchId: string,
  initialCheck: RecipientCheck | null,
  initialError: string | null,
) {
  const [check, setCheck] = useState<RecipientCheck | null>(initialCheck);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const running = check?.status === 'RUNNING';

  const refresh = useCallback(() => {
    void fetchRecipientCheckClient(researchId).then((result) => {
      if (result.ok) {
        setCheck(result.data.check);
        setError(null);
      } else {
        setError(result.message);
      }
    });
  }, [researchId]);

  useEffect(() => {
    if (!running) return;

    const timer = setInterval(() => {
      void fetchRecipientCheckClient(researchId).then((result) => {
        if (result.ok) {
          setCheck(result.data.check);
          setError(null);
        } else {
          setError(result.message);
        }
      });
    }, 1_000);

    return () => clearInterval(timer);
  }, [researchId, running]);

  function start(): void {
    if (starting || running) return;

    setStarting(true);
    setError(null);

    void (async () => {
      const result = await checkRecipientsAction(researchId);

      if (!result.ok) {
        setError(result.message);
        toast.error('Could not check recipients', {
          description: result.message,
        });
        setStarting(false);
        return;
      }

      setCheck(result.data.check);
      setStarting(false);
    })();
  }

  return {
    check,
    error,
    checking: starting || running,
    start,
    refresh,
  };
}
