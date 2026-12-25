'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { conversationsApi, numbersApi } from '@/lib/api/endpoints';
import type { ConversationCounts, WhatsAppNumber } from '@/types/api';

/** The numbers this user may see. Live events refresh them (see use-socket). */
export function useNumbers(): UseQueryResult<WhatsAppNumber[]> {
  return useQuery({
    queryKey: ['whatsapp-numbers'],
    queryFn: numbersApi.list,
    staleTime: 60_000,
  });
}

export function useNumber(id: string | null | undefined): WhatsAppNumber | undefined {
  return useNumbers().data?.find((n) => n.id === id);
}

export function useCounts(): ConversationCounts | undefined {
  return useQuery({
    queryKey: ['conversation-counts'],
    queryFn: conversationsApi.counts,
    staleTime: 60_000,
  }).data;
}

export const canSend = (n: WhatsAppNumber | undefined): boolean => !n || (n.isActive && n.isConnected);
