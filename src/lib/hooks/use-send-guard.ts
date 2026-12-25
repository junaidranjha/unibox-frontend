'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { contactName } from '@/lib/format';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { Conversation } from '@/types/api';

/** A message must not get lost unnoticed because its writer moved on to another chat or page. */
export function useSendGuard(): void {
  const qc = useQueryClient();
  const router = useRouter();

  useEffect(
    () =>
      useInboxStore.subscribe(({ failure, selectedConversationId, setSelected }, before) => {
        if (!failure || failure === before.failure) return;
        const { key, conversationId, unconfirmed, reason } = failure;
        if (selectedConversationId === conversationId && window.location.pathname.startsWith('/inbox')) return;
        const chat = qc.getQueryData<Conversation>(['conversation', conversationId]);
        const message = `Your message${chat ? ` to ${contactName(chat.contact)}` : ''}`;
        toast.error(unconfirmed ? `${message} may not have arrived` : `${message} was not sent`, {
          id: key,
          description: reason,
          duration: 15_000,
          action: {
            label: 'Open chat',
            onClick: () => {
              setSelected(conversationId);
              router.push('/inbox');
            },
          },
        });
      }),
    [qc, router],
  );

  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent): void => {
      const { outbox, files } = useInboxStore.getState();
      if (outbox.length > 0 || Object.values(files).some(Boolean)) e.preventDefault();
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, []);
}
