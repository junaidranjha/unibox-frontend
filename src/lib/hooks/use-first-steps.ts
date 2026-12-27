import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { isManager } from '@/components/inbox/conversation-menu';
import { conversationsApi, firstStepsApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { stepsOf, type FirstStep } from '@/lib/first-steps';
import { canSend } from '@/lib/number-problems';
import { useAlertStore } from '@/lib/stores/alert.store';
import { useAuthStore } from '@/lib/stores/auth.store';
import { TOUCH } from '@/lib/stores/ui.store';
import { offerUndo } from '@/lib/undo';
import type { MyFirstSteps } from '@/types/api';
import { useAlertEmailsOn, useMe } from './use-alerts';
import { useNumbers } from './use-inbox-data';
import { useMedia } from './use-media';
import { useOtherManagers } from './use-number-problems';

const KEY = ['first-steps'];
const ID = 'first-steps';

/** For somebody new: what to do first, and what is done already. Everybody else has none. */
export function useFirstSteps(): {
  /** Undefined while that is not known yet. */
  state: MyFirstSteps['state'] | undefined;
  /** Null while something of it is still loading. */
  list: FirstStep[] | null;
  /** Emails would go out, but this person has not confirmed the address. */
  isUnconfirmed: boolean;
} {
  const user = useAuthStore((s) => s.user);
  // The ticks change elsewhere: a colleague joins, or they answer a chat in another tab.
  const qc = useQueryClient();
  const { data, isError } = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const answer = await firstStepsApi.get();
      // "You are set up" stays while somebody looks at it.
      const isOnScreen = answer.state === 'DONE' && !!document.querySelector('[data-steps-over]');
      // The answer may be older than a change that is still being saved. It is asked again after that.
      const isSaving = qc.isMutating({ mutationKey: KEY }) > 0;
      return ((isOnScreen || isSaving) && qc.getQueryData<MyFirstSteps>(KEY)) || answer;
    },
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const isNeeded = data?.state === 'OPEN' || data?.state === 'HIDDEN';
  const emails = useAlertEmailsOn();
  const me = useMe(emails && isNeeded).data;
  const numbers = useNumbers().data;
  const popups = useAlertStore((s) => s.popups);
  const isTouch = useMedia(TOUCH);
  const managers = useOtherManagers().map((m) => m.name);

  // Customers often write before anybody can try it with a second phone. The one who waits longest comes first.
  const { data: waiting, isPending } = useQuery({
    queryKey: ['first-waiting'],
    queryFn: () => conversationsApi.list({ scope: 'needs-reply', limit: 50 }).then((r) => r.data),
    enabled: isNeeded && data.steps?.hasReplied === false,
  });
  const chat = waiting?.find(
    (c) =>
      c.canReply &&
      (!c.assignment || c.assignment.userId === user?.id) &&
      numbers?.some((n) => n.id === c.whatsappNumberId && canSend(n)),
  );

  const isLoaded = !!data?.steps && !!numbers && (!emails || !!me) && (data.steps.hasReplied || !isPending);
  return {
    state: isError && !data ? null : data?.state,
    list: isLoaded
      ? stepsOf({
          steps: data.steps!,
          isManager: isManager(user),
          managers,
          numbers,
          popups,
          isTouch,
          isMailed: emails && !!me?.emailConfirmedAt,
          chat,
        })
      : null,
    isUnconfirmed: emails && !!me && !me.emailConfirmedAt,
  };
}

export function useChangeFirstSteps(): {
  setState: (state: 'OPEN' | 'HIDDEN' | 'DONE') => void;
  setWorksAlone: () => void;
  /** They see that all is done. It stays on the screen until `end`. */
  markDone: () => void;
  end: () => void;
  refetch: () => void;
} {
  const qc = useQueryClient();
  const refetch = (): void => void qc.invalidateQueries({ queryKey: KEY });
  const show = (change: (old: MyFirstSteps) => MyFirstSteps): void => {
    void qc.cancelQueries({ queryKey: KEY });
    qc.setQueryData<MyFirstSteps>(KEY, (old) => old && change(old));
  };
  const { mutate } = useMutation({
    mutationKey: KEY,
    scope: { id: ID }, // one after the other, so that "Undo" comes last
    mutationFn: (send: () => Promise<void>) => send(),
    onError: (err) => void toast.error(apiErrorMessage(err, 'That was not saved. Try again.')),
    onSettled: () => {
      if (qc.isMutating({ mutationKey: KEY }) === 1) refetch(); // this one was the last
    },
  });
  const setState = (state: 'OPEN' | 'HIDDEN' | 'DONE'): void => {
    show((old) => ({ ...old, state }));
    mutate(() => firstStepsApi.update(state));
  };
  const saveAlone = (worksAlone: boolean): void => {
    show((old) => ({ ...old, steps: old.steps && { ...old.steps, worksAlone } }));
    mutate(() => firstStepsApi.setWorksAlone(worksAlone));
  };
  return {
    setState: (state) => {
      setState(state);
      if (state === 'HIDDEN') offerUndo(ID, 'Hidden. You find them again in Settings', () => setState('OPEN'));
    },
    setWorksAlone: () => {
      saveAlone(true);
      offerUndo(ID, 'Good. You can invite people later under Team', () => saveAlone(false));
    },
    // When that fails, it is shown once more. It waits its turn, so that "Undo" comes last.
    markDone: () => mutate(() => firstStepsApi.update('DONE').catch(() => undefined)),
    end: () => show((old) => ({ ...old, state: 'DONE' })),
    refetch,
  };
}
