'use client';

import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { approvedApi, configApi, conversationsApi } from '@/lib/api/endpoints';
import { approvedForKey } from '@/lib/approved';
import { blanksOf } from '@/lib/approved-text';
import { contactName, firstName, greetingName } from '@/lib/format';
import { canSend } from '@/lib/number-problems';
import { timeLeft } from '@/lib/reply-time';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { ApprovedForChat, ApprovedMessage, ApprovedMessages, Conversation, UsableMessage, WhatsAppNumber } from '@/types/api';

const KEY = ['approved-messages'];

/** Whether approved messages exist here. Undefined while that is not known yet. */
export function useApprovedOn(): boolean | undefined {
  const config = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  return config.data ? !!config.data.approvedMessages?.enabled : undefined;
}

export function useApproved(enabled = true): UseQueryResult<ApprovedMessages> {
  return useQuery({
    queryKey: KEY,
    queryFn: approvedApi.list,
    enabled,
    staleTime: 60_000,
    // A pause or a message's time as a cheap one can end without any event.
    refetchInterval: 10 * 60_000,
  });
}

/** Whether customers of this number can get approved messages. */
export function useHasApproved(number: WhatsAppNumber | undefined): boolean {
  return !!useApprovedOn() && number?.provider === 'META' && !!number.wabaId;
}

/** What this customer can get. Asked for once their 24 hours are over, or soon will be. */
export function useApprovedFor(conversation: Conversation, number: WhatsAppNumber | undefined): UseQueryResult<ApprovedForChat> {
  const isNear = !conversation.canReply || timeLeft(conversation, Date.now()) !== null;
  return useQuery({
    queryKey: approvedForKey(conversation.id),
    queryFn: () => conversationsApi.approved(conversation.id),
    enabled: useHasApproved(number) && canSend(number) && isNear && conversation.status !== 'RESOLVED',
    staleTime: 30_000,
    refetchInterval: 5 * 60_000, // a pause, a limit or a price can change without any event
  });
}

/** This person was told what approved messages are, here or on another device. */
export function useMeetApproved(conversationId: string): () => void {
  const qc = useQueryClient();
  return () => {
    qc.setQueryData<ApprovedForChat>(approvedForKey(conversationId), (v) => v && { ...v, isKnown: true });
    approvedApi.seen().catch(() => undefined); // then they are told once more
  };
}

/** Opens the form of an approved message, with what is already known about its blanks. Nothing is sent by it. */
export function useStartApproved({ id, contact }: Conversation): (message: UsableMessage) => void {
  const qc = useQueryClient();
  const me = useAuthStore((s) => s.user?.name);
  const meet = useMeetApproved(id);
  return ({ id: messageId, name, text }) => {
    const { blankValues, approvedForms, setApprovedForm } = useInboxStore.getState();
    const known: Record<string, string> = {
      'First name': greetingName(contactName(contact)),
      'Your name': me ? firstName(me) : '',
    };
    const values = Object.fromEntries(blanksOf(text).map((b) => [b, blankValues[id]?.[b] || known[b] || '']));
    const { sentId } = qc.getQueryData<ApprovedForChat>(approvedForKey(id)) ?? {};
    setApprovedForm(id, { id: messageId, name, values, afterId: sentId ?? null, agreed: approvedForms[id]?.agreed });
    meet();
  };
}

/** Show the server's answer at once: the changed message, or null for one that was deleted. */
export function usePutApproved(): (id: string, saved: ApprovedMessage | null, wabaId?: string) => void {
  const qc = useQueryClient();
  return (id, saved, wabaId) => {
    qc.setQueryData<ApprovedMessages>(KEY, (all) =>
      all && {
        ...all,
        accounts: all.accounts.map((a) => {
          const isIn = a.messages.some((m) => m.id === id);
          if (!isIn) return saved && a.wabaId === wabaId ? { ...a, messages: [...a.messages, saved] } : a;
          return { ...a, messages: a.messages.flatMap((m) => (m.id !== id ? [m] : saved ? [saved] : [])) };
        }),
      },
    );
    void qc.invalidateQueries({ queryKey: KEY });
  };
}
