import type { Metadata } from 'next';

import { MailboxSettingsPage } from '@/_pages/mailbox-settings';

export const metadata: Metadata = {
  title: 'Mailbox sync settings | SDR Assistant',
};

export const dynamic = 'force-dynamic';

export default function Page() {
  return <MailboxSettingsPage />;
}
