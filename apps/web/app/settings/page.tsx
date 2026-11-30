import type { Metadata } from 'next';

import { SettingsPage } from '@/_pages/settings';

export const metadata: Metadata = {
  title: 'Settings | SDR Assistant',
};

export const dynamic = 'force-dynamic';

export default function Page() {
  return <SettingsPage />;
}
