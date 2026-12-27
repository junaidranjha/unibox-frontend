import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { popupWords } from '@/lib/alerts';
import { noticeLooking, startAlerts } from '@/lib/live-alerts';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { WhatsAppNumber } from '@/types/api';

/** Sound and pop-ups, on every page. */
export function useLiveAlerts(): void {
  const userId = useAuthStore((s) => s.user?.id);
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const selected = useInboxStore((s) => s.selectedConversationId);
  const chat = useRef<string | null>(null);
  chat.current = pathname === '/inbox' ? selected : null;

  useEffect(() => {
    if (!userId) return;
    return startAlerts({
      words: (alerts) => popupWords(alerts, qc.getQueryData<WhatsAppNumber[]>(['whatsapp-numbers']) ?? []),
      chatOnScreen: () => chat.current,
      open: (id) => {
        if (id) useInboxStore.setState({ selectedConversationId: id, handOver: null, choosing: null, reminding: null });
        router.push('/inbox');
      },
    });
  }, [userId, qc, router]);

  useEffect(noticeLooking, [pathname, selected]);
}
