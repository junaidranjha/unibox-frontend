'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { CreditCard, ExternalLink, Loader2, MessageCircle, Smartphone, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { OutsideLink } from '@/components/approved/outside-link';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, startOnTitle } from '@/components/ui/dialog';
import { numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { APP_NAME } from '@/lib/brand';
import { freeAsked, freeMeaning, FREE_REPLIES, isCountShown, META_PAYMENT, META_PRICES, monthOf, usedOf } from '@/lib/free-replies';
import { useApprovedOn } from '@/lib/hooks/use-approved';
import { useAutoMessagesOn } from '@/lib/hooks/use-auto-messages';
import { useFocusWhenLost } from '@/lib/hooks/use-focus-when-lost';
import { useFreeReplies } from '@/lib/hooks/use-free-replies';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useReader } from '@/lib/hooks/use-number-problems';
import { capital } from '@/lib/number-problems';
import { phoneWith } from '@/lib/phone-app';
import { useUiStore } from '@/lib/stores/ui.store';
import type { FreeReplies, WhatsAppNumber } from '@/types/api';

/** One window for the whole app, opened with `setFreeOf`. */
export function FreeRepliesWindow(): JSX.Element | null {
  const { freeOf, setFreeOf } = useUiStore();
  const number = useNumbers().data?.find((n) => n.id === freeOf);
  const { of } = useFreeReplies();
  const free = number && of(number);
  const last = useRef(freeOf);
  const focusIfLost = useFocusWhenLost(() => {
    const main = document.querySelector('main')!;
    const next = main.querySelector<HTMLElement>(`[data-menu-of="${last.current}"], [data-notices]`) ?? main;
    if (next === main) main.tabIndex = -1;
    next.focus({ preventScroll: true });
  });
  const isOver = !!freeOf && (!number || free === null); // removed meanwhile, or without a limit
  useEffect(() => {
    if (isOver) setFreeOf(null);
  }, [isOver, setFreeOf]);
  if (!number || !free) return null;
  return (
    <FreeRepliesDialog
      number={number}
      free={free}
      onClose={() => {
        last.current = freeOf;
        setFreeOf(null);
        focusIfLost(); // what opened it often goes with the answer
      }}
    />
  );
}

/** "on 1 January". With the time where the account's midnight is another moment here. */
function startsAgain({ endsAt }: FreeReplies): string {
  const at = new Date(endsAt);
  const time = format(at, 'HH:mm');
  return `on ${format(at, 'd MMMM')}${time === '00:00' ? '' : ` at ${time}`}`;
}

function FreeRepliesDialog({ number: n, free: f, onClose }: { number: WhatsAppNumber; free: FreeReplies; onClose: () => void }): JSX.Element {
  const qc = useQueryClient();
  const reader = useReader()(n);
  const { name, isManager } = reader;
  const approvedOn = useApprovedOn();
  const autosOn = useAutoMessagesOn();
  const isPaid = f.hasPayment || f.state === 'PAID';
  const isPressing = f.state === 'ENDING' || f.state === 'OUT' || f.state === 'REFUSED';
  const asked = freeAsked(f, reader);
  const phone = phoneWith(n);

  const paid = useMutation({
    mutationFn: () => numbersApi.sayPaid(n.id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['whatsapp-numbers', 'free'] });
      toast.success('Good. We stop warning, unless Meta refuses a reply');
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'That was not saved. Try again.')),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md" onOpenAutoFocus={startOnTitle}>
        <DialogHeader>
          <DialogTitle tabIndex={-1} className="outline-none">
            Free replies on {name}
          </DialogTitle>
        </DialogHeader>
        <DialogDescription asChild>
          <div className="text-[13px]">
            {isCountShown(f) && (
              <>
                <p className="digits text-foreground">
                  <b className="text-[17px] font-semibold">{usedOf(f)}</b> of 1,000 used in {monthOf(f)}
                </p>
                <div className="meter" aria-hidden="true" data-low={f.state === 'LOW' || f.state === 'ENDING' || f.state === 'OUT' ? '' : undefined} data-bad={f.state === 'REFUSED' ? '' : undefined}>
                  <i style={{ width: `${Math.min(100, (f.used / FREE_REPLIES) * 100)}%` }} />
                </div>
              </>
            )}
            <p className={f.state === 'FINE' || f.state === 'PAID' ? 'text-pretty' : 'text-pretty text-foreground'}>
              {isCountShown(f) && f.countedFrom && (
                <>Counted since {format(new Date(f.countedFrom), 'd MMMM')}. Replies from before that are not in it. </>
              )}
              {freeMeaning(f, isManager)} {isCountShown(f) && `The free replies start again ${startsAgain(f)}.`}
              {isManager && asked && ` ${asked}`}
            </p>
          </div>
        </DialogDescription>
        <div className="grid gap-3 text-[13px]">
          <Fact icon={MessageCircle} title="What counts">
            Every reply in your own words delivered from {APP_NAME}
            {autosOn && !n.phoneApp && ', automatic ones too'}. Replies from another program on this number use them up too, but we
            can’t see those.
          </Fact>
          {approvedOn && (
            <Fact icon={CreditCard} title="What is charged separately">
              Approved messages, which you need after 24 hours or to write first. They are not part of the 1,000 free replies.
            </Fact>
          )}
          {n.phoneApp && (
            <Fact icon={Smartphone} title="What is always free">
              {isManager && phone ? `Messages you send on the phone ${phone}.` : 'Messages sent on the phone that uses this number.'}
            </Fact>
          )}
          <Fact icon={TriangleAlert} title="After 1,000">
            Meta, WhatsApp’s owner, charges for each reply. Your company pays this to Meta, not to us. Without a payment method
            there, those replies are not delivered. <OutsideLink href={META_PRICES}>See Meta’s price list</OutsideLink>
          </Fact>
        </div>
        {!isPaid && (
          <p className="soft text-pretty text-xs">
            {isManager
              ? 'Has Meta got your payment method already? Then tell us, and we stop warning you.'
              : [`${capital(reader.helpers)} can add a payment method.`, asked].filter(Boolean).join(' ')}
          </p>
        )}
        <DialogFooter>
          {isPaid || !isManager ? (
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          ) : (
            <>
              <Button variant="outline" busy={paid.isPending} onClick={() => paid.mutate()}>
                {paid.isPending && <Loader2 className="animate-spin" />}
                Meta has my payment method
              </Button>
              <Button asChild variant={isPressing ? undefined : 'outline'}>
                <a href={META_PAYMENT} target="_blank" rel="noreferrer noopener">
                  Add one at Meta <ExternalLink aria-hidden="true" />
                  <span className="sr-only">, opens a new tab</span>
                </a>
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const Fact = ({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }): JSX.Element => (
  <div className="flex gap-3">
    <Icon className="soft mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
    <p className="min-w-0 text-pretty">
      <b className="block font-semibold">{title}</b>
      {children}
    </p>
  </div>
);
