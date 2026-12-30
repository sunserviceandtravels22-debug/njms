import React from 'react';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/shell/AppShell';
import { getSessionUser } from '@/server/auth';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser().catch(() => null);
  if (!user) {
    redirect('/login');
  }
  return (
    <AppShell
      userRole={user.role}
      userName={user.name}
      userId={user.id}
      userLang={(user.lang as 'en' | 'hi') ?? 'en'}
    >
      {children}
    </AppShell>
  );
}
