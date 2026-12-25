'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { ThemeProvider } from 'next-themes';
import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { USER_STORAGE_KEY } from '@/lib/api/tokens';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';

export function Providers({ children }: { children: React.ReactNode }): JSX.Element {
  const hydrate = useAuthStore((s) => s.hydrate);
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 5_000 },
        },
      }),
  );

  // However a session ends or changes hands, nothing of the previous user's may stay behind.
  useEffect(
    () =>
      useAuthStore.subscribe(({ user }, { user: prev }) => {
        if (user?.id === prev?.id && user?.organizationId === prev?.organizationId) return;
        client.clear();
        useInboxStore.getState().reset();
      }),
    [client],
  );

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
        <Toaster richColors position="top-right" />
        {process.env.NODE_ENV === 'development' && <ReactQueryDevtools initialIsOpen={false} buttonPosition="top-left" />}
      </QueryClientProvider>
    </ThemeProvider>
  );
}
