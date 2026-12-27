'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { useEffect, useState } from 'react';
import { Notices } from '@/components/ui/notices';
import { USER_STORAGE_KEY } from '@/lib/api/tokens';
import { useAuthStore } from '@/lib/stores/auth.store';
import { forgetQueues, resumeOutbox } from '@/lib/outbox';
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

    const stop = useAuthStore.subscribe(({ user, ended }, { user: prev, hydrated }) => {
      if (user?.id === prev?.id && user?.organizationId === prev?.organizationId) return;
      stopKeeping?.();
      stopKeeping = undefined;
      // At the start of the page nobody has been here yet, and clearing would drop what an open page is asking for.
      // Between two people it must happen, also at the second sign-in: a late answer can arrive in between.
      if (hydrated) client.clear();
      clearToasts();
      forgetQueues();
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
        <Notices />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
