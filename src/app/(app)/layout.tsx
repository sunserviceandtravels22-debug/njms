import React from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { getSessionUser } from '@/server/auth';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser().catch(() => null);
  return (
    <AppShell
      userRole={user?.role ?? 'OWNER'}
      userName={user?.name ?? 'Shop User'}
      userLang={(user?.lang as 'en' | 'hi') ?? 'en'}
    >
      {children}
    </AppShell>
  );
}
