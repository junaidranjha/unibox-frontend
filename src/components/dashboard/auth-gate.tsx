'use client';

import { useRouter } from 'next/navigation';
import { Fragment, useEffect } from 'react';
import { useAuthStore } from '@/lib/stores/auth.store';

export function AuthGate({ children }: { children: React.ReactNode }): JSX.Element | null {
  const router = useRouter();
  const { user, hydrated, ended } = useAuthStore();

  useEffect(() => {
    if (!hydrated || user) return;
    // Come back to this page after a session ran out, but not when leaving was the plan.
    const here = window.location.pathname + window.location.search + window.location.hash;
    router.replace(ended && ended !== 'expired' ? '/login' : `/login?next=${encodeURIComponent(here)}`);
  }, [hydrated, user, ended, router]);

  if (!hydrated || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }
  // Another person or workspace starts with fresh screens, even in a tab that stayed open.
  return <Fragment key={`${user.id}/${user.organizationId}`}>{children}</Fragment>;
}
