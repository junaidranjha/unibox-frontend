'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { conversationsApi, numbersApi } from '@/lib/api/endpoints';
import { numberName } from '@/lib/number-name';
import type { ConversationCounts, WhatsAppNumber } from '@/types/api';

/** The numbers this user may see. Live events refresh them (see use-socket). */
export function useNumbers(): UseQueryResult<WhatsAppNumber[]> {
  return useQuery({
    queryKey: ['whatsapp-numbers'],
    queryFn: numbersApi.list,
    staleTime: 60_000,
  });
}

/** A number's name for a sentence, clear also when another number has the same name. */
export function useNumberName(number: WhatsAppNumber): string {
  return numberName(number, useNumbers().data);
}

export function useCounts(): ConversationCounts | undefined {
  return useQuery({
    queryKey: ['conversation-counts'],
    queryFn: conversationsApi.counts,
    staleTime: 60_000,
  }).data;
}

export const canSend = (n: WhatsAppNumber | undefined): boolean => !n || (n.isActive && n.isConnected);
