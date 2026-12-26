'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { PageBody, Section, SectionRow } from '@/components/dashboard/section';
import { Topbar } from '@/components/dashboard/topbar';
import { isManager } from '@/components/inbox/conversation-menu';
import { AddNumberDialog } from '@/components/numbers/add-number-dialog';
import { AssignUsersDialog } from '@/components/numbers/assign-users-dialog';
import { Connect360DialogButton } from '@/components/numbers/connect-360dialog-button';
import { ConnectNumberDialog, metaDetailsOn, phoneAppOn, type NumberWay } from '@/components/numbers/connect-number-dialog';
import { ConnectPhoneAppDialog, ImportDetailsDialog } from '@/components/numbers/connect-phone-app-dialog';
import { ConnectUnofficialDialog } from '@/components/numbers/connect-unofficial-dialog';
import { EmbeddedSignupButton } from '@/components/numbers/embedded-signup-button';
import { NumberRow, type NumberDialog } from '@/components/numbers/number-row';
import { ReconnectDialog } from '@/components/numbers/reconnect-dialog';
import { RemoveNumberDialog } from '@/components/numbers/remove-number-dialog';
import { RenameNumberDialog } from '@/components/numbers/rename-number-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { configApi, numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage, loadProblem } from '@/lib/api/errors';
import { APP_NAME } from '@/lib/brand';
import { useAlertEmailsOn, useMe } from '@/lib/hooks/use-alerts';
import { useFocusWhenLost } from '@/lib/hooks/use-focus-when-lost';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useCanFix } from '@/lib/hooks/use-number-problems';
import { numberName } from '@/lib/number-name';
import { isWorking } from '@/lib/number-problems';
import { useAuthStore } from '@/lib/stores/auth.store';

export default function NumbersPage(): JSX.Element {
  const canManage = isManager(useAuthStore((s) => s.user));
  const [adding, setAdding] = useState<'choose' | NumberWay | null>(null);
  const [dialog, setDialog] = useState<{ kind: NumberDialog; id: string } | null>(null);
  // A link in an email can open a window too, and then there is no button to go back to.
  const lastOpen = useRef<string | undefined>(undefined);
  const focusIfLost = useFocusWhenLost(() => {
    const title = document.querySelector<HTMLElement>('main h1');
    if (title) title.tabIndex = -1;
    (document.querySelector<HTMLElement>(`[data-menu-of="${lastOpen.current}"]`) ?? title)?.focus();
  });
  const close = (): void => {
    lastOpen.current = dialog?.id;
    setDialog(null);
    focusIfLost();
  };

  const qc = useQueryClient();
  const turnOff = useMutation({
    mutationFn: (id: string) => numbersApi.update(id, { isActive: false }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
      close();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'It was not turned off. Try again.')),
  });

  const disconnect = useMutation({
    mutationFn: numbersApi.disconnect,
    onSuccess: close,
    onError: (err) => toast.error(apiErrorMessage(err, 'It may still be connected. Try again.')),
    onSettled: () => qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] }),
  });

  const numbers = useNumbers();
  const me = useMe(useAlertEmailsOn() && canManage).data;
  const { data: config, isPending: loading } = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  const metaOn = !!config?.embeddedSignup.enabled && !!config.embeddedSignup.metaAppId;
  const threeSixtyOn = !!config?.threeSixtyDialog.enabled;
  const qrOn = !!config?.unofficial.enabled;
  const phoneOn = phoneAppOn(config);
  const detailsOn = !loading && metaDetailsOn(config);
  const canAdd = loading || metaOn || threeSixtyOn || qrOn || phoneOn || detailsOn;

  // The button in an email about a number that stopped working.
  const canFix = useCanFix();
  const isLoaded = !loading && !!numbers.data;
  useEffect(() => {
    const id = isLoaded && new URLSearchParams(window.location.search).get('fix');
    const number = id && numbers.data?.find((n) => n.id === id);
    if (!id) return;
    window.history.replaceState(null, '', window.location.pathname); // once only, also after a reload
    const say = (text: string): void => void toast.message(text, { duration: 10_000 });
    if (!number) {
      say(canManage ? 'This number is not here any more.' : 'This number is not one of yours.');
      return;
    }
    const name = numberName(number, numbers.data);
    if (!number.isActive) {
      say(
        !number.isConnected
          ? `${name} is turned off and not connected, so no messages arrive here.`
          : number.outage?.cause === 'TEST'
            ? `${name} is turned off, and a test message did not arrive on it.`
            : `${name} is turned off, so nobody can send from it.`,
      );
    } else if (isWorking(number)) toast.success(`${name} works again`);
    else if (canFix(number)) setDialog({ kind: 'reconnect', id });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the numbers have loaded
  }, [isLoaded]);

  // A single way needs no window to choose it.
  const onlyOne = !detailsOn && !threeSixtyOn && qrOn !== phoneOn;
  const chosen = numbers.data?.find((n) => n.id === dialog?.id);
  // There is more than one way, so a window explains which is for whom.
  const chooser = (
    <Button variant={metaOn && !phoneOn ? 'outline' : 'default'} onClick={() => setAdding(!onlyOne ? 'choose' : qrOn ? 'qr' : 'phone-app')}>
      <Plus className="h-4 w-4" /> Connect a number
    </Button>
  );

  return (
    <>
      <Topbar title="Numbers" />
      <PageBody>
        {canManage && !!numbers.data?.length && me && !me.emailConfirmedAt && (
          <div className="notice !m-0 !w-full !max-w-none" data-wraps>
            <Mail aria-hidden="true" />
            <p className="min-w-0 flex-1 text-pretty">We can’t email you when a number stops.</p>
            <Link className="pill" href="/settings#alerts">
              Confirm your address
            </Link>
          </div>
        )}
        <Section
          title="Your WhatsApp numbers"
          description={
            canManage
              ? 'Each number keeps its own name and colour across the inbox.'
              : 'These are the numbers you can reply from.'
          }
          action={
            canManage &&
            (phoneOn ? (
              chooser
            ) : (
              <div className="flex flex-wrap gap-2">
                {metaOn && (
                  <EmbeddedSignupButton
                    metaAppId={config.embeddedSignup.metaAppId}
                    graphApiVersion={config.embeddedSignup.graphApiVersion}
                  />
                )}
                {threeSixtyOn && !qrOn && <Connect360DialogButton />}
                {qrOn && chooser}
                {detailsOn && !qrOn && (
                  <Button variant={metaOn || threeSixtyOn ? 'outline' : 'default'} onClick={() => setAdding('manual')}>
                    <Plus className="h-4 w-4" /> Add with Meta details
                  </Button>
                )}
              </div>
            ))
          }
        >
          {numbers.isPending &&
            [0, 1, 2].map((i) => (
              <SectionRow key={i}>
                <Skeleton className="h-6 w-full" />
              </SectionRow>
            ))}
          {numbers.isError && !numbers.data && (
            <SectionRow role="alert">
              <span className="flex-1">Your numbers did not load. {loadProblem(numbers.error)}</span>
              <Button variant="outline" onClick={() => void numbers.refetch()}>
                Try again
              </Button>
            </SectionRow>
          )}
          {numbers.data?.map((n) => (
            <NumberRow
              key={n.id}
              number={n}
              canManage={canManage}
              onOpen={(kind) => setDialog({ kind, id: n.id })}
            />
          ))}
          {numbers.data?.length === 0 && (
            <SectionRow className="soft justify-center py-10 text-center">
              {!canManage
                ? 'You have no numbers yet. Ask an admin to give you one.'
                : canAdd
                  ? 'No numbers yet. Connect one to see its chats in the inbox.'
                  : 'No numbers yet, and none can be connected right now.'}
            </SectionRow>
          )}
        </Section>
      </PageBody>

      <AddNumberDialog open={adding === 'manual'} onOpenChange={(o) => !o && setAdding(null)} />
      <ConnectUnofficialDialog open={adding === 'qr'} onOpenChange={(o) => !o && setAdding(null)} />
      {adding === 'choose' && config && (
        <ConnectNumberDialog config={config} onChoose={setAdding} onClose={() => setAdding(null)} />
      )}
      {adding === 'phone-app' && <ConnectPhoneAppDialog onClose={() => setAdding(null)} />}
      {chosen && dialog?.kind === 'reconnect' && <ReconnectDialog number={chosen} onClose={close} />}
      {chosen?.phoneApp && dialog?.kind === 'import' && (
        <ImportDetailsDialog number={chosen} phoneApp={chosen.phoneApp} onClose={close} />
      )}
      {chosen && dialog?.kind === 'disconnect' && (
        <ConfirmDialog
          title={`Disconnect ${numberName(chosen, numbers.data)}?`}
          description={`Its chats stay here, but new messages stop arriving and nobody can send from it. WhatsApp Business on the phone keeps working. To also remove ${APP_NAME} on the phone, open WhatsApp Business, then Settings, Account, Business Platform.`}
          action="Disconnect"
          pending={disconnect.isPending}
          onConfirm={() => disconnect.mutate(chosen.id)}
          onClose={close}
        />
      )}
      {chosen && dialog?.kind === 'rename' && <RenameNumberDialog number={chosen} onClose={close} />}
      {chosen && dialog?.kind === 'people' && <AssignUsersDialog open number={chosen} onOpenChange={close} />}
      {chosen && dialog?.kind === 'turn-off' && (
        <ConfirmDialog
          title={`Turn off ${numberName(chosen, numbers.data)}?`}
          description="Nobody can send from it until you turn it on again. New messages from customers still arrive."
          action="Turn off"
          pending={turnOff.isPending}
          onConfirm={() => turnOff.mutate(chosen.id)}
          onClose={close}
        />
      )}
      {chosen && dialog?.kind === 'remove' && <RemoveNumberDialog number={chosen} onClose={close} />}
    </>
  );
}
