import Link from 'next/link';

import { fetchFirstContactSuppressions } from '@/entities/research';
import { SuppressionSettings } from '@/features/manage-suppressions';

export async function SettingsPage() {
  const suppressions = await fetchFirstContactSuppressions();

  return (
    <main>
      <div className="page-header">
        <div>
          <h1>Settings</h1>
          <p className="muted">Stored in PostgreSQL and applied by the API.</p>
        </div>
      </div>

      <section className="card">
        <div className="card-header">
          <h2>Research</h2>
          <Link href="/settings/research" className="button small">
            Open
          </Link>
        </div>
        <p className="muted">
          Search and page-collection behaviour of the research pipeline.
        </p>
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Mailbox synchronization</h2>
          <Link href="/settings/mailbox" className="button small">
            Open
          </Link>
        </div>
        <p className="muted">
          How often every enabled mailbox is checked, and the automatic
          synchronization schedule shared by all accounts.
        </p>
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Email accounts</h2>
          <Link href="/settings/email-accounts" className="button small">
            Open
          </Link>
        </div>
        <p className="muted">
          Mailboxes for future communication with discovered companies. SMTP and
          IMAP are configured per account and credentials are stored encrypted.
        </p>
      </section>

      {suppressions.ok ? (
        <SuppressionSettings initial={suppressions.data} />
      ) : (
        <section className="card">
          <h2>Communication suppression</h2>
          <p className="form-error" role="alert">
            Could not load the suppression list.
          </p>
          <p className="hint">{suppressions.message}</p>
        </section>
      )}

      <p className="muted page-footer">
        <Link href="/">← Home</Link>
      </p>
    </main>
  );
}
