'use client';

import { useState, useTransition, type FormEvent } from 'react';

import type { FirstContactSuppression } from '@/entities/research/client';
import { formatDateTime } from '@/shared/lib/format';
import { toast } from '@/shared/lib/toast';

import { addSuppressionAction, removeSuppressionAction } from '../api/actions';
import {
  parseSuppressionInput,
  SUPPRESSION_REASON_LABELS,
  SUPPRESSION_SCOPE_LABELS,
} from '../model/suppression';

type SuppressionSettingsProps = {
  readonly initial: readonly FirstContactSuppression[];
};

/**
 * Global do-not-contact list. This is configuration only: it never sends,
 * contacts or approves anything, and it has no per-company review step.
 */
export function SuppressionSettings({ initial }: SuppressionSettingsProps) {
  const [items, setItems] = useState<FirstContactSuppression[]>([...initial]);
  const [scope, setScope] = useState<'EMAIL' | 'DOMAIN'>('EMAIL');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [requestError, setRequestError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [removePending, startRemoveTransition] = useTransition();

  function clearError(field: string): void {
    setFieldErrors((current) => {
      if (current[field] === undefined) return current;

      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    const parsed = parseSuppressionInput({ scope, value, note });

    if (!parsed.ok) {
      setFieldErrors(parsed.fieldErrors);
      return;
    }

    setFieldErrors({});
    setRequestError(null);

    startTransition(async () => {
      const result = await addSuppressionAction({ scope, value, note });

      if (!result.ok) {
        if (result.fieldErrors !== undefined) {
          setFieldErrors(result.fieldErrors);
        }
        setRequestError(result.message);
        return;
      }

      setItems((current) => [
        result.suppression,
        ...current.filter((item) => item.id !== result.suppression.id),
      ]);
      setValue('');
      setNote('');
      toast.success('Suppression added');
    });
  }

  function remove(item: FirstContactSuppression): void {
    startRemoveTransition(async () => {
      const result = await removeSuppressionAction(item.id);

      if (!result.ok) {
        toast.error('Could not remove the suppression', {
          description: result.message,
        });
        return;
      }

      setItems((current) => current.filter((row) => row.id !== item.id));
      toast.success('Suppression removed');
    });
  }

  return (
    <section className="card">
      <h2>Communication suppression</h2>
      <p className="muted">
        Global do-not-contact memory, independent of a research and of a
        mailbox. An opt-out detected in previous correspondence is added
        automatically at the exact address; a domain entry blocks every address
        on that domain.
      </p>

      <form className="form" noValidate onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="suppression-scope">Scope</label>
          <select
            id="suppression-scope"
            value={scope}
            disabled={pending}
            onChange={(event) => {
              setScope(
                event.currentTarget.value === 'DOMAIN' ? 'DOMAIN' : 'EMAIL',
              );
              clearError('scope');
            }}
          >
            <option value="EMAIL">Email address</option>
            <option value="DOMAIN">Company domain</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="suppression-value">
            {scope === 'DOMAIN' ? 'Company domain' : 'Email address'}
          </label>
          <input
            id="suppression-value"
            type="text"
            value={value}
            maxLength={320}
            placeholder={
              scope === 'DOMAIN' ? 'example.com' : 'owner@example.com'
            }
            disabled={pending}
            aria-invalid={fieldErrors['value'] !== undefined}
            onChange={(event) => {
              setValue(event.currentTarget.value);
              clearError('value');
            }}
          />
          <p className="hint">
            {scope === 'DOMAIN'
              ? 'Enter the domain without a scheme or path. Public mailbox-provider domains are rejected.'
              : 'The exact address that asked not to be contacted.'}
          </p>
          {fieldErrors['value'] !== undefined && (
            <p className="field-error">{fieldErrors['value']}</p>
          )}
        </div>

        <div className="field">
          <label htmlFor="suppression-note">Note (optional)</label>
          <input
            id="suppression-note"
            type="text"
            value={note}
            maxLength={500}
            disabled={pending}
            onChange={(event) => {
              setNote(event.currentTarget.value);
              clearError('note');
            }}
          />
          {fieldErrors['note'] !== undefined && (
            <p className="field-error">{fieldErrors['note']}</p>
          )}
        </div>

        {requestError !== null && (
          <p className="form-error" role="alert">
            {requestError}
          </p>
        )}

        <div className="actions">
          <button type="submit" className="button" disabled={pending}>
            {pending ? 'Adding…' : 'Add suppression'}
          </button>
        </div>
      </form>

      <div className="mt-4 border-t border-border pt-4">
        <h3 className="preview-heading">Suppressed addresses and domains</h3>

        {items.length === 0 ? (
          <p className="muted">No suppressions yet.</p>
        ) : (
          <ul className="attachment-list">
            {items.map((item) => (
              <li key={item.id} className="attachment-row">
                <span className="attachment-name">
                  {item.value}
                  <span className="muted">
                    {' '}
                    · {SUPPRESSION_SCOPE_LABELS[item.scope]} ·{' '}
                    {SUPPRESSION_REASON_LABELS[item.reason]}
                  </span>
                  <span className="muted">
                    {' '}
                    · added {formatDateTime(item.createdAt)}
                  </span>
                  {item.note !== null && (
                    <span className="hint"> — {item.note}</span>
                  )}
                </span>
                <button
                  type="button"
                  className="button small secondary"
                  disabled={removePending}
                  aria-label={`Remove suppression ${item.value}`}
                  onClick={() => {
                    remove(item);
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
