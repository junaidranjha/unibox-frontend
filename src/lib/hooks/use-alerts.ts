import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { alertsApi, configApi, meApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { newAlert } from '@/lib/alerts';
import type { Alerts, NumberAlert } from '@/types/api';

/** Whether we send emails about customers and numbers at all. */
export const useAlertEmailsOn = (): boolean =>
  !!useQuery({ queryKey: ['public-config'], queryFn: configApi.get }).data?.alertEmails?.enabled;

/** Yourself. People confirm their address in another tab, or on another device. */
export const useMe = (enabled: boolean) =>
  useQuery({ queryKey: ['me'], queryFn: meApi.me, enabled, refetchOnWindowFocus: 'always' });

const KEY = ['alerts'];
const SAVING = ['save-alerts'];

export function useAlerts() {
  const qc = useQueryClient();
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const answer = await alertsApi.get();
      // It may be older than a choice that is still being saved. It is asked again after that.
      return (qc.isMutating({ mutationKey: SAVING }) > 0 && qc.getQueryData<Alerts>(KEY)) || answer;
    },
  });
}

/** What somebody chose for this number. */
export const alertOf = (alerts: Alerts | undefined, id: string): NumberAlert =>
  alerts?.numbers.find((a) => a.whatsappNumberId === id) ?? newAlert(id);

/** Shows a choice at once and saves it, one after the other. After the last one, what the server has is shown. */
export function useSaveAlerts() {
  const qc = useQueryClient();
  const { mutate } = useMutation({
    mutationKey: SAVING,
    scope: { id: 'alerts' },
    mutationFn: (send: () => Promise<void>) => send(),
    onError: (err) => void toast.error(apiErrorMessage(err, 'We do not know if this was saved. Look at your alerts again.')),
    onSettled: () => {
      if (qc.isMutating({ mutationKey: SAVING }) === 1) void qc.invalidateQueries({ queryKey: KEY }); // this one was the last
    },
  });
  const show = (change: (old: Alerts) => Alerts): void => {
    void qc.cancelQueries({ queryKey: KEY });
    qc.setQueryData<Alerts>(KEY, (old) => old && change(old));
  };
  const saveNumbers = (numbers: NumberAlert[]): void => {
    const ids = numbers.map((n) => n.whatsappNumberId);
    show((old) => ({ ...old, numbers: [...old.numbers.filter((n) => !ids.includes(n.whatsappNumberId)), ...numbers] }));
    mutate(() => alertsApi.saveNumbers(numbers));
  };
  return {
    saveNumbers,
    /** Builds on the newest choice: somebody can press faster than the screen is drawn. */
    changeNumber: (id: string, change: (old: NumberAlert) => NumberAlert): void =>
      saveNumbers([change(alertOf(qc.getQueryData<Alerts>(KEY), id))]),
    save: (choice: { emailAfter: number } | { popupText: boolean }): void => {
      show((old) => ({ ...old, ...choice }));
      mutate(() => alertsApi.update(choice));
    },
  };
}
