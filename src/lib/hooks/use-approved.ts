'use client';

import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { approvedApi, configApi } from '@/lib/api/endpoints';
import type { ApprovedMessage, ApprovedMessages } from '@/types/api';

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
