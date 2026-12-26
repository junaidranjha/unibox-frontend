import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { toast } from 'sonner';
import { alertsApi, configApi, meApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { newAlert } from '@/lib/alerts';
import type { Alerts, NumberAlert } from '@/types/api';

/** Whether ingeniousTrio sends emails about customers and numbers at all. */
export const useAlertEmailsOn = (): boolean =>
  !!useQuery({ queryKey: ['public-config'], queryFn: configApi.get }).data?.alertEmails?.enabled;

/** Yourself. People confirm their address in another tab, or on another device. */
export const useMe = (enabled: boolean) =>
  useQuery({ queryKey: ['me'], queryFn: meApi.me, enabled, refetchOnWindowFocus: 'always' });

export const useAlerts = (enabled: boolean) => useQuery({ queryKey: ['alerts'], queryFn: alertsApi.get, enabled });

/** What somebody chose for this number. */
export const alertOf = (alerts: Alerts | undefined, id: string): NumberAlert =>
  alerts?.numbers.find((a) => a.whatsappNumberId === id) ?? newAlert(id);

/** Shows a choice at once and saves it, one after the other. When that fails, what the server has comes back. */
export function useSaveAlerts() {
  const qc = useQueryClient();
  const failed = useRef(false);
  const { mutate } = useMutation({
    mutationKey: ['save-alerts'],
    scope: { id: 'alerts' },
    mutationFn: (send: () => Promise<void>) => send(),
    onError: (err) => {
      failed.current = true;
      toast.error(apiErrorMessage(err, 'We do not know if this was saved. Look at your alerts again.'));
    },
    onSettled: () => {
      if (!failed.current || qc.isMutating({ mutationKey: ['save-alerts'] }) > 1) return;
      failed.current = false;
      void qc.invalidateQueries({ queryKey: ['alerts'] });
    },
  });
  const show = (change: (old: Alerts) => Alerts): void => {
    void qc.cancelQueries({ queryKey: ['alerts'] });
    qc.setQueryData<Alerts>(['alerts'], (old) => old && change(old));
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
      saveNumbers([change(alertOf(qc.getQueryData<Alerts>(['alerts']), id))]),
    saveEmailAfter: (emailAfter: number): void => {
      show((old) => ({ ...old, emailAfter }));
      mutate(() => alertsApi.update({ emailAfter }));
    },
  };
}
