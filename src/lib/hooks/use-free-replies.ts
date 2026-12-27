import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { listOf } from '@/lib/format';
import { numberName } from '@/lib/number-name';
import type { FreeReplies, WhatsAppNumber } from '@/types/api';
import { useOtherManagers } from './use-number-problems';
import { useNow } from './use-now';

/** Below the numbers, so whatever refreshes those refreshes this. */
const KEY = ['whatsapp-numbers', 'free'];
const HOUR = 60 * 60_000;

/** The free replies of a number. Null: it has no such limit. Undefined: not known, or not yet. */
export function useFreeReplies(): { of: (n: WhatsAppNumber) => FreeReplies | null | undefined; isFailed: boolean } {
  const now = useNow();
  const { data, isError } = useQuery({
    queryKey: KEY,
    queryFn: numbersApi.freeReplies,
    staleTime: 60_000,
    // Every reply changes the count, but the server says so only when it starts to matter. A new month has no event.
    refetchInterval: ({ state }) => {
      const ends = (state.data ?? []).map((f) => new Date(f.endsAt).getTime() - Date.now() + 2_000);
      return Math.max(10_000, Math.min(HOUR, ...ends));
    },
  });
  return {
    of: (n) => {
      if (n.provider !== 'META') return null;
      if (!data) return undefined;
      const free = data.find((f) => f.numberId === n.id);
      if (!free) return null;
      return new Date(free.endsAt).getTime() <= now ? { ...free, state: 'UNKNOWN' } : free;
    },
    isFailed: isError && !data,
  };
}

export function useFreeActions(): {
  hide: (n: WhatsAppNumber, state: FreeReplies['state']) => void;
  ask: (n: WhatsAppNumber) => void;
  isAsking: boolean;
} {
  const qc = useQueryClient();
  const managers = useOtherManagers();
  const refetch = (): Promise<void> => qc.invalidateQueries({ queryKey: KEY });
  const failed = (err: unknown): void => {
    toast.error(apiErrorMessage(err, 'That was not saved. Try again.'));
    void refetch();
  };
  const hide = useMutation({
    mutationFn: ({ n, state }: { n: WhatsAppNumber; state: FreeReplies['state'] }) => numbersApi.hideFree(n.id, state),
    // Gone at once.
    onMutate: ({ n, state }) =>
      qc.setQueryData<FreeReplies[]>(KEY, (all) => all?.map((f) => (f.numberId === n.id && f.state === state ? { ...f, isHidden: true } : f))),
    onError: failed,
  });
  const ask = useMutation({
    mutationFn: (n: WhatsAppNumber) => numbersApi.askAboutFree(n.id),
    onSuccess: (_, n) => {
      const names = managers.map((m) => m.name);
      const asked = names.length === 1 ? `${names[0]} is` : `${names.length && names.length < 4 ? listOf(names, 'and') : 'The owners and admins'} are`;
      toast.success(`${asked} asked to look at ${numberName(n, qc.getQueryData(['whatsapp-numbers']))}`);
      return refetch();
    },
    onError: failed,
  });
  return { hide: (n, state) => hide.mutate({ n, state }), ask: (n) => ask.mutate(n), isAsking: ask.isPending };
}
