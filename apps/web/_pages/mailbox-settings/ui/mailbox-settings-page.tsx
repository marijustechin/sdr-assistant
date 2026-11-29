import Link from 'next/link';

import { fetchSettings } from '@/entities/settings';
import { SettingsForm } from '@/features/update-settings';

export async function MailboxSettingsPage() {
  const result = await fetchSettings();

  if (!result.ok) {
    return (
      <main>
        <p className="breadcrumb">
          <Link href="/settings">← Settings</Link>
        </p>

        <div className="status error">
          <span className="dot" aria-hidden="true" />
          Could not load the settings
        </div>
        <pre>{result.message}</pre>
      </main>
    );
  }

  const group = result.data.groups.find(
    (candidate) => candidate.key === 'communication.mailboxSync',
  );

  return (
    <main>
      <p className="breadcrumb">
        <Link href="/settings">← Settings</Link>
      </p>

      <div className="page-header">
        <div>
          <h1>Mailbox sync settings</h1>
          <p className="muted">
            How often every enabled email account is checked automatically.
            Manual checks are always available from the account list.
          </p>
        </div>
      </div>

      {group !== undefined && group.items.length > 0 ? (
        <SettingsForm groups={[group]} />
      ) : (
        <section className="card">
          <h2>No mailbox settings yet</h2>
          <p className="muted">
            No mailbox synchronization settings are registered in the API.
          </p>
        </section>
      )}

      <p className="muted page-footer">
        <Link href="/settings">← Settings</Link>
      </p>
    </main>
  );
}
