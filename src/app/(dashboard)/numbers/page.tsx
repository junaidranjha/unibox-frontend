'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, QrCode } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageBody, Section, SectionRow } from '@/components/dashboard/section';
import { Topbar } from '@/components/dashboard/topbar';
import { isManager } from '@/components/inbox/conversation-menu';
import { AddNumberDialog } from '@/components/numbers/add-number-dialog';
import { AssignUsersDialog } from '@/components/numbers/assign-users-dialog';
import { Connect360DialogButton } from '@/components/numbers/connect-360dialog-button';
import { ConnectUnofficialDialog } from '@/components/numbers/connect-unofficial-dialog';
import { EmbeddedSignupButton } from '@/components/numbers/embedded-signup-button';
import { NumberRow, type NumberDialog } from '@/components/numbers/number-row';
import { RemoveNumberDialog } from '@/components/numbers/remove-number-dialog';
import { RenameNumberDialog } from '@/components/numbers/rename-number-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { configApi, numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage, loadProblem } from '@/lib/api/errors';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useAuthStore } from '@/lib/stores/auth.store';

export default function NumbersPage(): JSX.Element {
  const canManage = isManager(useAuthStore((s) => s.user));
  const [adding, setAdding] = useState<'qr' | 'manual' | null>(null);
  const [dialog, setDialog] = useState<{ kind: NumberDialog; id: string } | null>(null);
  const close = (): void => setDialog(null);

  const qc = useQueryClient();
  const turnOff = useMutation({
    mutationFn: (id: string) => numbersApi.update(id, { isActive: false }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
      close();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'It was not turned off. Try again.')),
  });

  const numbers = useNumbers();
  const { data: config } = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  const metaOn = !!config?.embeddedSignup.enabled && !!config.embeddedSignup.metaAppId;
  const threeSixtyOn = !!config?.threeSixtyDialog.enabled;
  const qrOn = !!config?.unofficial.enabled;
  const chosen = numbers.data?.find((n) => n.id === dialog?.id);

  return (
    <>
      <Topbar title="Numbers" />
      <PageBody>
        <Section
          title="Your WhatsApp numbers"
          description={
            canManage
              ? 'Each number keeps its own name and colour across the inbox.'
              : 'These are the numbers you can reply from.'
          }
          action={
            canManage && (
              <div className="flex flex-wrap gap-2">
                {metaOn && (
                  <EmbeddedSignupButton
                    metaAppId={config.embeddedSignup.metaAppId}
                    graphApiVersion={config.embeddedSignup.graphApiVersion}
                  />
                )}
                {threeSixtyOn && <Connect360DialogButton />}
                {qrOn && (
                  <Button variant="outline" onClick={() => setAdding('qr')}>
                    <QrCode className="h-4 w-4" /> Connect with QR code
                  </Button>
                )}
                <Button
                  variant={metaOn || threeSixtyOn || qrOn ? 'outline' : 'default'}
                  onClick={() => setAdding('manual')}
                >
                  <Plus className="h-4 w-4" /> Add with Meta details
                </Button>
              </div>
            )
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
              <Button size="sm" variant="outline" onClick={() => void numbers.refetch()}>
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
              {canManage
                ? 'No numbers yet. Connect one to see its chats in the inbox.'
                : 'You have no numbers yet. Ask an admin to give you one.'}
            </SectionRow>
          )}
        </Section>
      </PageBody>

      <AddNumberDialog open={adding === 'manual'} onOpenChange={(o) => !o && setAdding(null)} />
      <ConnectUnofficialDialog open={adding === 'qr'} onOpenChange={(o) => !o && setAdding(null)} />
      {chosen && dialog?.kind === 'reconnect' && (
        <ConnectUnofficialDialog open number={chosen} onOpenChange={close} />
      )}
      {chosen && dialog?.kind === 'rename' && <RenameNumberDialog number={chosen} onClose={close} />}
      {chosen && dialog?.kind === 'people' && <AssignUsersDialog open number={chosen} onOpenChange={close} />}
      {chosen && dialog?.kind === 'turn-off' && (
        <ConfirmDialog
          title={`Turn off ${chosen.displayName}?`}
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
