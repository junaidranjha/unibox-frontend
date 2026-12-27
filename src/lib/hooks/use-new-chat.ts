'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { isManager } from '@/components/inbox/conversation-menu';
import { configApi, newChatsApi, type NewChatTo } from '@/lib/api/endpoints';
import { NEW_CHAT_OPTIONS } from '@/lib/approved';
import { canSend } from '@/lib/number-problems';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { FirstChoice, KnownPerson, LookUp, NewChatOptions, WhatsAppNumber } from '@/types/api';
import { useNumbers } from './use-inbox-data';

export interface FromNumber {
  number: WhatsAppNumber;
  /** Sends only messages that Meta approved. */
  isOfficial: boolean;
  /** Connected through 360dialog, for which approved messages are not there yet. */
  isLater: boolean;
  /** Why nobody, or not this person, can write to somebody new from it. */
  off: string | null;
}

/** Why a number cannot be chosen. */
export const OFF = { gone: 'Not connected', never: 'Can’t write first', admins: 'Only admins write first' };

/** The numbers this person works on. Undefined while that is not known yet; empty when nobody can write first here. */
export function useFromNumbers(): FromNumber[] | undefined {
  const user = useAuthStore((s) => s.user);
  const numbers = useNumbers().data;
  const config = useQuery({ queryKey: ['public-config'], queryFn: configApi.get }).data;
  if (!numbers || !config || !user) return undefined;
  const manages = isManager(user);
  const [hasApproved, hasQr] = [!!config.approvedMessages?.enabled, config.unofficial.enabled];
  if (!hasApproved && !(hasQr && manages)) return [];
  return numbers
    .filter((n) => manages || n.assignedUserIds.includes(user.id))
    .map((number) => {
      const isQr = number.provider === 'UNOFFICIAL';
      const isOn = isQr ? hasQr : hasApproved && (number.provider !== 'META' || !!number.wabaId);
      return {
        number,
        isOfficial: number.provider === 'META',
        isLater: number.provider === 'THREESIXTYDIALOG',
        off: !canSend(number) ? OFF.gone : !isOn ? OFF.never : isQr && !manages ? OFF.admins : null,
      };
    });
}

export function useNewChatOptions(): UseQueryResult<NewChatOptions> {
  return useQuery({
    queryKey: NEW_CHAT_OPTIONS,
    queryFn: newChatsApi.options,
    refetchOnMount: 'always',
    refetchInterval: 60_000, // agents get no event when a message is approved, paused or changed
  });
}

/** The team may send it now. */
export const isUsable = ({ state }: FirstChoice): boolean => state === 'ready' || state === 'turns' || state === 'ends';

/** Whether there is a chat with them already. Each new phone number counts towards a limit, so it is asked for only once. */
export function useLookUp(to: NewChatTo | null): UseQueryResult<LookUp> {
  return useQuery({
    queryKey: ['new-chat-look-up', to],
    queryFn: () => newChatsApi.lookUp(to!),
    enabled: !!to,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

/** Customers of this name or number, from the chats that this person can see. */
export function usePeople(q: string): { people: KnownPerson[]; isDone: boolean } {
  const { data, isSuccess } = useQuery({
    queryKey: ['new-chat-people', q],
    queryFn: () => newChatsApi.people(q),
    enabled: !!q,
    staleTime: 30_000,
    retry: 1,
  });
  return { people: (q && data) || [], isDone: isSuccess };
}

/** The value, once it has not changed for a while. */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
