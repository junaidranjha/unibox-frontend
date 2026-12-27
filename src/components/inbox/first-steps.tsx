'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Circle, CircleCheck, Loader2, Mail } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Section, SectionRow } from '@/components/dashboard/section';
import { SidebarToggle } from '@/components/dashboard/sidebar-toggle';
import { turnPopupsOn } from '@/components/inbox/alert-strip';
import { rowToFocus } from '@/components/inbox/hand-over-dialog';
import { useConnectNumber } from '@/components/numbers/connect-number';
import { Steps } from '@/components/numbers/steps-dialog';
import { InviteDialog } from '@/components/team/invite-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  startOnTitle,
} from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { Skeleton } from '@/components/ui/skeleton';
import { conversationsApi } from '@/lib/api/endpoints';
import { APPROVED_PAGE } from '@/lib/approved';
import type { FirstStep } from '@/lib/first-steps';
import { useChangeFirstSteps, useFirstSteps } from '@/lib/hooks/use-first-steps';
import { useFocusWhenLost } from '@/lib/hooks/use-focus-when-lost';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useMedia } from '@/lib/hooks/use-media';
import { useAlertStore } from '@/lib/stores/alert.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { ONE_COLUMN, useUiStore } from '@/lib/stores/ui.store';
import { formatPhone } from '@/lib/utils';
import type { WhatsAppNumber } from '@/types/api';

const countDone = (list: FirstStep[]): number => list.filter((s) => s.isDone).length;

/** Beside the list while no chat is open, for somebody new. On a phone it takes turns with the list. */
export function FirstSteps(): JSX.Element {
  const { list, isUnconfirmed } = useFirstSteps();
  const { setState, markDone, end, refetch } = useChangeFirstSteps();
  const hasNumbers = !!useNumbers().data?.length;
  const { stepsOpen, setStepsOpen } = useUiStore();
  const isSeen = !useMedia(ONE_COLUMN) || stepsOpen || !hasNumbers;
  const [trying, setTrying] = useState<WhatsAppNumber | null>(null);
  const [isInviting, setInviting] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  // The button of a step goes when the step is done.
  const focusIfLost = useFocusWhenLost(() => title.current?.focus({ preventScroll: true }));
  const connect = useConnectNumber(focusIfLost);
  const done = list && countDone(list);
  const isAllDone = !!list && done === list.length;
  useEffect(focusIfLost, [done, list?.length, focusIfLost]);

  // Shown once, then it is gone for good, but not before they turn to something else.
  const latest = useRef({ markDone, end, setState });
  latest.current = { markDone, end, setState };
  const ending = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isOver = isAllDone && isSeen;
  const isOpenAgain = !!list && !isAllDone;
  useEffect(() => {
    const wasOver = ending.current !== undefined;
    if (!isOver && !(wasOver && isOpenAgain)) return;
    clearTimeout(ending.current); // it did not end: "Undo", or React runs effects twice in development
    ending.current = undefined;
    if (!isOver) return latest.current.setState('OPEN');
    latest.current.markDone();
    return () => void (ending.current = setTimeout(() => latest.current.end()));
  }, [isOver, isOpenAgain]);

  /** So that the row of a chat can be seen. */
  function showList(): void {
    const { setNumberFilter, setScope, setSearch } = useInboxStore.getState();
    setNumberFilter(null);
    setScope('all');
    setSearch('');
    setStepsOpen(false);
  }

  function leave(state: 'HIDDEN' | 'DONE'): void {
    setStepsOpen(false);
    setState(state);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.chat-list [aria-pressed]')?.focus({ preventScroll: true }));
  }

  return (
    <section className="chat" aria-label="First steps">
      <div className="toolbar steps-bar">
        {hasNumbers ? (
          <IconButton label="Back to chats" onClick={() => setStepsOpen(false)}>
            <ChevronLeft className="h-4 w-4" />
          </IconButton>
        ) : (
          <SidebarToggle />
        )}
      </div>
      <div className="steps-pane thin-scroll">
        {!list ? (
          <div className="steps" role="status" aria-label="Loading first steps">
            <Skeleton className="mb-2 h-[18px] w-2/5" />
            <Skeleton className="mb-3.5 h-3 w-3/5" />
            <ul className="overflow-hidden rounded-xl border">
              {[0, 1, 2, 3].map((i) => (
                <SectionRow key={i} className="min-h-16">
                  <Skeleton className="h-6 w-full" />
                </SectionRow>
              ))}
            </ul>
          </div>
        ) : isAllDone ? (
          <div className="steps text-center" data-steps-over="">
            <CircleCheck className="mx-auto h-[34px] w-[34px] text-[var(--brand)]" strokeWidth={1.8} aria-hidden="true" />
            <h2 ref={title} tabIndex={-1} className="mt-2.5">
              You are set up
            </h2>
            <p className="soft mb-3.5 mt-0.5 text-pretty">
              New messages to your numbers appear in the list. This page goes away by itself.
            </p>
            {isUnconfirmed && <Unconfirmed />}
            <Button onClick={() => leave('DONE')}>Go to my chats</Button>
          </div>
        ) : (
          <div className="steps">
            <h2 ref={title} tabIndex={-1}>
              First steps
            </h2>
            <p className="soft digits mb-3.5 mt-0.5">
              {done} of {list.length} done. In any order, whenever you like.
            </p>
            <ul className="overflow-hidden rounded-xl border">
              {list.map((s) => (
                <Step
                  key={s.id}
                  step={s}
                  isNext={s === list.find((o) => !o.isDone && !o.isWaiting)}
                  connect={connect}
                  onReply={() => {
                    if (!s.chat) return setTrying(s.number!);
                    showList();
                    useInboxStore.getState().setSelected(s.chat.id);
                  }}
                  onInvite={() => setInviting(true)}
                />
              ))}
            </ul>
            {isUnconfirmed && <Unconfirmed />}
            <button
              type="button"
              className="soft mt-1.5 min-h-10 text-[13px] underline underline-offset-[3px] hover:text-[var(--ink)]"
              onClick={() => leave('HIDDEN')}
            >
              Hide these steps
            </button>
          </div>
        )}
      </div>
      {connect.windows}
      {trying && (
        <FirstChatDialog
          number={trying}
          waitingId={list?.find((s) => s.id === 'reply')?.chat?.id}
          onArrived={showList}
          onClose={() => setTrying(null)}
        />
      )}
      <InviteDialog
        open={isInviting}
        onOpenChange={(open) => {
          setInviting(open);
          if (!open) refetch();
        }}
      />
    </section>
  );
}

function Step({
  step: { id, isDone, title, text, isWaiting, button: label, number, chat },
  isNext,
  connect,
  onReply,
  onInvite,
}: {
  step: FirstStep;
  isNext: boolean;
  connect: ReturnType<typeof useConnectNumber>;
  onReply: () => void;
  onInvite: () => void;
}): JSX.Element {
  const isAsking = useAlertStore((s) => s.isAsking);
  const { setWorksAlone } = useChangeFirstSteps();
  const hasNumber = !!useNumbers().data?.length;
  const variant = isNext ? 'default' : 'outline';
  const button = (label: string, onClick: () => void): JSX.Element => (
    <Button variant={variant} onClick={onClick}>
      {label}
    </Button>
  );
  const link = (label: string, href: string): JSX.Element => (
    <Button asChild variant={variant}>
      <Link href={href}>{label}</Link>
    </Button>
  );

  function action(): React.ReactNode {
    switch (id) {
      case 'connect':
        if (hasNumber) return link('Open Numbers', '/numbers');
        return connect.canAdd && connect.buttons;
      case 'reply':
        return (chat || number) && button(chat ? 'Open the chat' : 'Try it', onReply);
      case 'alerts':
        return !isAsking && button('Turn on pop-ups', () => void turnPopupsOn());
      case 'approved':
        return link(label!, APPROVED_PAGE);
      case 'invite':
        return button('Invite someone', onInvite);
      default:
        return null;
    }
  }

  return (
    <SectionRow className="step">
      <span className="step-text">
        {isDone ? (
          <CircleCheck className="text-[var(--brand)]" aria-hidden="true" />
        ) : (
          <Circle className="soft" aria-hidden="true" />
        )}
        <b className="block font-semibold">
          <span className="sr-only">{isDone ? 'Done: ' : 'To do: '}</span>
          {title}
        </b>
        <span className="soft text-pretty">
          {id === 'connect' && !isDone && !hasNumber && !connect.isLoading && !connect.needsPhone
            ? connect.canAdd
              ? 'You need two IDs and an access token from Meta, WhatsApp’s owner.'
              : 'None can be connected right now.'
            : id === 'alerts' && isAsking
              ? 'Your browser is asking now. Choose “Allow”.'
              : text}
          {id === 'invite' && !isDone && (
            <button type="button" className="block min-h-6 underline underline-offset-[3px] hover:text-[var(--ink)] touch:min-h-11 touch:pr-3" onClick={setWorksAlone}>
              I work alone
            </button>
          )}
        </span>
      </span>
      {!isDone && !isWaiting && action()}
    </SectionRow>
  );
}

const Unconfirmed = (): JSX.Element => (
  <div className="notice !mx-0 !mb-2 !mt-3 !w-full !max-w-none text-left" data-wraps="">
    <Mail aria-hidden="true" />
    <p className="min-w-0 flex-1 text-pretty">We can’t email you yet when customers wait.</p>
    <Link className="pill" href="/settings#alerts">
      Confirm your address
    </Link>
  </div>
);

/** A real message is the best proof that it works. The window closes by itself when one arrives. */
function FirstChatDialog({
  number,
  waitingId,
  onArrived,
  onClose,
}: {
  number: WhatsAppNumber;
  /** A customer waits now, on any number. */
  waitingId: string | undefined;
  onArrived: () => void;
  onClose: () => void;
}): JSX.Element {
  const newest = useQuery({
    queryKey: ['first-chat', number.id],
    queryFn: () => conversationsApi.list({ whatsappNumberId: number.id, limit: 1 }).then(({ data }) => data[0] ?? null),
    refetchInterval: 3000,
    gcTime: 0, // what was new last time is not new now
  }).data;
  const before = useRef<string | undefined>(undefined);
  const arrived = useRef<string | null>(null);
  const latest = useRef({ onArrived, onClose });
  latest.current = { onArrived, onClose };
  useEffect(() => {
    let id = waitingId;
    if (newest !== undefined) {
      const now = `${newest?.id} ${newest?.lastMessageAt}`;
      before.current ??= now;
      if (now !== before.current && newest?.lastMessage?.direction === 'INBOUND') id ??= newest.id;
    }
    if (!id || arrived.current) return;
    arrived.current = id;
    latest.current.onArrived();
    toast.success('It arrived. Open it and answer');
    latest.current.onClose();
  }, [newest, waitingId]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-w-md"
        onOpenAutoFocus={startOnTitle}
        returnFocus={(opener) => (arrived.current && rowToFocus(arrived.current)) || opener}
      >
        <DialogHeader>
          <DialogTitle tabIndex={-1} className="outline-none">
            Answer a first chat
          </DialogTitle>
          <DialogDescription>So you see that it really works.</DialogDescription>
        </DialogHeader>
        <Steps
          steps={[
            <>
              From another phone, send a WhatsApp message to{' '}
              <b className="digits whitespace-nowrap font-semibold">{formatPhone(number.displayPhone)}</b>.
            </>,
            'It appears in the list here. Open it and answer.',
          ]}
        />
        <p className="flex items-center gap-2.5 text-sm font-medium" role="status">
          <Loader2 className="soft h-4 w-4 flex-none motion-safe:animate-spin" aria-hidden="true" />
          Waiting for your message…
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One line above the chats leads to them: on a phone always, elsewhere while a chat covers them. */
export function FirstStepsRow(): JSX.Element | null {
  const { list, state } = useFirstSteps();
  const setStepsOpen = useUiStore((s) => s.setStepsOpen);
  const { selectedConversationId: openId, setSelected } = useInboxStore();
  if (state !== 'OPEN') return null;
  return (
    <button
      type="button"
      className="later-row steps-row"
      data-first-steps=""
      data-covered={openId ? '' : undefined}
      onClick={() => {
        setSelected(null);
        setStepsOpen(true);
        requestAnimationFrame(() => document.querySelector<HTMLElement>('.steps h2')?.focus({ preventScroll: true }));
      }}
    >
      <CircleCheck aria-hidden="true" />
      <span className="flex-1">First steps</span>
      {list && (
        <span className="soft digits">
          {countDone(list)} of {list.length} done
        </span>
      )}
      <ChevronRight aria-hidden="true" />
    </button>
  );
}

/** In Settings, while they are hidden and something is still open. */
export function HiddenFirstSteps(): JSX.Element | null {
  const { list, state } = useFirstSteps();
  const { setState } = useChangeFirstSteps();
  const router = useRouter();
  const open = list ? list.length - countDone(list) : 0;
  if (state !== 'HIDDEN' || open === 0) return null;
  return (
    <Section title="First steps">
      <SectionRow className="flex-wrap justify-between gap-y-2.5">
        <span className="soft min-w-0 flex-1 basis-60 text-pretty">
          You hid the first steps. {open === 1 ? '1 is' : `${open} are`} still open.
        </span>
        <Button
          variant="outline"
          onClick={() => {
            setState('OPEN');
            useInboxStore.getState().setSelected(null);
            useUiStore.getState().setStepsOpen(true);
            router.push('/inbox');
          }}
        >
          Show them again
        </Button>
      </SectionRow>
    </Section>
  );
}
