'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { phoneAppOn } from '@/components/numbers/connect-number-dialog';
import { isManager } from '@/components/inbox/conversation-menu';
import { configApi, membersApi, numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { clockTime, firstName, listOf } from '@/lib/format';
import { numberName } from '@/lib/number-name';
import { canReconnect, isBlocked, type Reader } from '@/lib/number-problems';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { Member, NumberGap, NumberTest, OutageCause, OutageResult, TestNotice, WhatsAppNumber } from '@/types/api';
import { useNumbers } from './use-inbox-data';
import { useNow } from './use-now';

const useMembers = (): Member[] =>
  useQuery({ queryKey: ['members'], queryFn: membersApi.list, staleTime: 60_000 }).data ?? [];

/** Nobody else is in the workspace, as far as we know. */
export const useIsAlone = (): boolean => useMembers().length === 1;

/** The owners and admins besides this person. Their first names, or full ones where two are the same. */
export function useOtherManagers(): { userId: string; name: string }[] {
  const userId = useAuthStore((s) => s.user?.id);
  const managers = useMembers().filter((m) => m.role !== 'AGENT');
  const isShared = (m: Member): boolean => managers.some((o) => o.id !== m.id && firstName(o.name) === firstName(m.name));
  return managers
    .filter((m) => m.userId !== userId)
    .map((m) => ({ userId: m.userId, name: isShared(m) ? m.name : firstName(m.name) }));
}

/** Everything that texts about a number depend on. */
export function useReader(): (number: WhatsAppNumber) => Reader {
  const user = useAuthStore((s) => s.user);
  const managers = useOtherManagers();
  const others = managers.map((m) => m.name);
  const numbers = useNumbers().data;
  const now = useNow();
  const config = useQuery({ queryKey: ['public-config'], queryFn: configApi.get }).data;
  const isQrOff = !!config && !config.unofficial.enabled;
  const helpers = others.length === 0 ? 'an admin' : listOf(others.length > 3 ? [...others.slice(0, 2), 'another admin'] : others, 'or');
  return (number) => ({ name: numberName(number, numbers), isManager: isManager(user), userId: user?.id, helpers, managers, now, isQrOff });
}

/** Whether this person can do something about a number that does not work. */
export function useCanFix(): (number: WhatsAppNumber) => boolean {
  const manages = isManager(useAuthStore((s) => s.user));
  const config = useQuery({ queryKey: ['public-config'], queryFn: configApi.get, enabled: manages }).data;
  return (n) => {
    if (!manages || !canReconnect(n)) return false;
    if (n.provider === 'UNOFFICIAL') return !!config?.unofficial.enabled;
    return !n.phoneApp || isBlocked(n) || phoneAppOn(config);
  };
}

interface Hiding {
  number: WhatsAppNumber;
  send: () => Promise<void>;
  patch: (n: WhatsAppNumber) => Partial<WhatsAppNumber>;
}
const withHidden = (test: NumberTest, notice: TestNotice): NumberTest => ({ ...test, hidden: [...test.hidden, notice] });

/** What people do about a number that does not work, or works again. */
export function useNumberProblem(): {
  hide: (number: WhatsAppNumber, outageId: string, state: OutageCause | OutageResult) => void;
  hideQuiet: (number: WhatsAppNumber) => void;
  hideTest: (number: WhatsAppNumber, notice: TestNotice) => void;
  ask: (number: WhatsAppNumber) => void;
  isAsking: boolean;
  giveCheck: (number: WhatsAppNumber, gap: NumberGap, to: { userId: string; name: string } | 'me') => void;
  checked: (number: WhatsAppNumber, gap: NumberGap) => void;
  isSaving: boolean;
} {
  const qc = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  const managers = useOtherManagers();
  const isAlone = useMembers().length < 2;
  const refetch = (): Promise<void> => qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
  const failed = (err: unknown): void => void toast.error(apiErrorMessage(err, 'That was not saved. Try again.'));

  const hide = useMutation({
    mutationFn: ({ send }: Hiding) => send(),
    // Gone at once.
    onMutate: ({ number, patch }) =>
      qc.setQueryData<WhatsAppNumber[]>(['whatsapp-numbers'], (all) =>
        all?.map((n) => (n.id === number.id ? { ...n, ...patch(n) } : n)),
      ),
    onError: (err) => {
      failed(err);
      void refetch();
    },
  });
  const ask = useMutation({
    mutationFn: (number: WhatsAppNumber) => numbersApi.askToLook(number.id),
    onSuccess: (_, number) => {
      const names = managers.map((m) => m.name);
      const asked = names.length === 1 ? `${names[0]} is` : `${names.length && names.length < 4 ? listOf(names, 'and') : 'The owners and admins'} are`;
      toast.success(`${asked} asked to look at ${numberName(number, qc.getQueryData(['whatsapp-numbers']))}`);
    },
    onError: failed,
    onSettled: refetch,
  });
  const giveCheck = useMutation({
    mutationFn: ({ number, gap, to }: { number: WhatsAppNumber; gap: NumberGap; to: { userId: string; name: string } | 'me' }) =>
      numbersApi.setChecker(number.id, { outageId: gap.id, userId: to === 'me' ? userId! : to.userId }),
    onSuccess: (_, { to }) =>
      toast.success(to === 'me' ? `You check the phone${isAlone ? '' : '. Your team sees it'}` : `${to.name} is asked to check the phone`),
    onError: failed,
    onSettled: refetch,
  });
  const checked = useMutation({
    mutationFn: ({ number, gap }: { number: WhatsAppNumber; gap: NumberGap }) => numbersApi.setChecked(number.id, gap.id),
    onSuccess: () =>
      toast.success(
        isAlone
          ? 'Good. Nothing left to check'
          : `Your team sees that you checked the phone at ${clockTime(new Date().toISOString())}`,
      ),
    onError: failed,
    onSettled: refetch,
  });

  return {
    // What is patched says what it was about, so a newer notice is not hidden.
    hide: (number, outageId, state) =>
      hide.mutate({
        number,
        send: () => numbersApi.hideNotice(number.id, { outageId, state }),
        patch: ({ outage, gap }) => ({
          outage: outage?.id === outageId && outage.cause === state ? { ...outage, isHidden: true } : outage,
          gap: gap?.id === outageId && gap.result === state ? { ...gap, isHidden: true } : gap,
        }),
      }),
    hideQuiet: (number) =>
      hide.mutate({
        number,
        send: () => numbersApi.hideQuiet(number.id, number.quiet!.since),
        patch: ({ quiet }) => ({ quiet: quiet?.since === number.quiet!.since ? { ...quiet, isHidden: true } : quiet }),
      }),
    hideTest: (number, notice) =>
      hide.mutate({
        number,
        send: () => numbersApi.hideTest(number.id, number.test!.id, notice),
        patch: ({ test }) => ({ test: test?.id === number.test!.id ? withHidden(test, notice) : test }),
      }),
    ask: (number) => ask.mutate(number),
    isAsking: ask.isPending,
    giveCheck: (number, gap, to) => giveCheck.mutate({ number, gap, to }),
    checked: (number, gap) => checked.mutate({ number, gap }),
    isSaving: giveCheck.isPending || checked.isPending,
  };
}
