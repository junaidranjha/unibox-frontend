'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { USER_STORAGE_KEY } from '@/lib/api/tokens';
import { useAuthStore } from '@/lib/stores/auth.store';
import { resumeOutbox } from '@/lib/outbox';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { forgetWork, keepWork, restoreWork } from '@/lib/stores/unsent-work';
import { clearToasts } from '@/lib/undo';
import type { SessionUser } from '@/types/api';

export function Providers({ children }: { children: React.ReactNode }): JSX.Element {
  const hydrate = useAuthStore((s) => s.hydrate);
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // By default requests wait silently while the browser says it is offline. Trying, and
          // saying that it failed, is clearer.
          queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 5_000, networkMode: 'always' },
          mutations: { networkMode: 'always' },
        },
      }),
  );

  // However a session ends or changes hands, nothing of the previous user's may stay behind.
  useEffect(() => {
    let stopKeeping: (() => void) | undefined;
    const ownerOf = (user: SessionUser): string => `${user.id}/${user.organizationId}`;
    const signedIn = useAuthStore.getState().user;
    if (signedIn) stopKeeping = keepWork(ownerOf(signedIn));

    const stop = useAuthStore.subscribe(({ user, ended }, { user: prev }) => {
      if (user?.id === prev?.id && user?.organizationId === prev?.organizationId) return;
      stopKeeping?.();
      stopKeeping = undefined;
      client.clear();
      clearToasts();
      useInboxStore.getState().reset();
      // After an expired session the same person can go on where they were; restoreWork checks who it is.
      if (prev && ended !== 'expired') forgetWork();
      if (!user) return;
      restoreWork(ownerOf(user));
      stopKeeping = keepWork(ownerOf(user));
      resumeOutbox(client);
    });
    return () => {
      stop();
      stopKeeping?.();
    };
  }, [client]);

  useEffect(() => {
    hydrate();
    // Tabs share stored tokens. Follow a sign-in or sign-out made in another tab, or this one would
    // show one user while sending another's token. The event never fires in the tab that wrote.
    const onStorage = (e: StorageEvent): void => {
      if (e.key === USER_STORAGE_KEY || e.key === null) hydrate();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [hydrate]);

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <QueryClientProvider client={client}>
        {children}
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: 'var(--menu-solid)',
              color: 'var(--ink)',
              border: 0,
              borderRadius: 12,
              boxShadow: 'var(--float)',
              fontFamily: 'inherit',
            },
            actionButtonStyle: {
              height: 28,
              padding: '0 12px',
              borderRadius: 14,
              background: 'var(--control)',
              color: 'var(--ink)',
              boxShadow: 'var(--lift)',
              fontSize: 13,
            },
          }}
        />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
