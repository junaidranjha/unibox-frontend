'use client';

import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { Check, CheckCheck, ChevronRight, CircleCheck, CircleHelp, Clock, Loader2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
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
import { Problem } from '@/components/ui/problem';
import { numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { clockTime } from '@/lib/format';
import { useFocusWhenLost } from '@/lib/hooks/use-focus-when-lost';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useCanFix, useNumberProblem, useReader } from '@/lib/hooks/use-number-problems';
import { useStepFocus } from '@/lib/hooks/use-step-focus';
import { alsoTold, canSend, hasPhone, isDoubted, outageOf, testState, whoActs } from '@/lib/number-problems';
import { phoneWith } from '@/lib/phone-app';
import { useUiStore } from '@/lib/stores/ui.store';
import { cn, formatPhone } from '@/lib/utils';
import type { WhatsAppNumber } from '@/types/api';
import { Way } from './connect-number-dialog';
import { RED_NOTICE, ReconnectDialog } from './reconnect-dialog';
import { Note, Steps } from './steps-dialog';

/** A little less than the server allows, so "Undo" never comes too late. */
const UNDO_MS = 13_000;

/** Two ticks that can still be taken back. */
interface Undoable {
  testId: string;
  numberId: string;
  name: string;
}

/** One window for the whole app, opened with `setTesting`. */
export function NumberTest(): JSX.Element | null {
  const { testing, setTesting } = useUiStore();
  const [undoable, setUndoable] = useState<Undoable | null>(null);
  const undo = useUndo(() => setUndoable(null));
  const number = useNumbers().data?.find((n) => n.id === testing);
  const [reconnecting, setReconnecting] = useState(false);
  const last = useRef<string | null>(null);
  const focusIfLost = useFocusWhenLost(() => {
    const main = document.querySelector('main')!;
    const next = main.querySelector<HTMLElement>(`[data-menu-of="${last.current}"], [data-notices]`) ?? main;
    if (next === main) main.tabIndex = -1;
    next.focus({ preventScroll: true });
  });
  function close(): void {
    last.current = testing;
    setTesting(null);
    setReconnecting(false);
    focusIfLost(); // what opened it often goes with the answer
  }

  // Removed, turned off or out for another reason meanwhile: the notice about that says more.
  const isOver = !!testing && (!number || (!reconnecting && !canSend(number)));
  useEffect(() => {
    if (!isOver) return;
    setUndoable(null);
    setTesting(null);
    setReconnecting(false);
  }, [isOver, setTesting]);

  useEffect(() => {
    if (!undoable) return;
    const timer = setTimeout(() => setUndoable(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undoable]);
  // The window has its own "Undo", and on a phone the notice would cover it.
  const { mutate } = undo;
  useEffect(() => {
    if (!undoable || testing) return;
    toast(`${undoable.name} is marked red`, {
      id: RED_NOTICE,
      duration: Infinity, // until the time is over
      action: { label: 'Undo', onClick: () => mutate(undoable) },
    });
    return () => void toast.dismiss(RED_NOTICE);
  }, [undoable, testing, mutate]);

  if (!number || isOver) return null;
  if (reconnecting) return <ReconnectDialog number={number} onClose={close} />;
  return (
    <NumberTestDialog
      key={number.id}
      number={number}
      undoable={undoable}
      setUndoable={setUndoable}
      undo={undo}
      onReconnect={() => {
        setUndoable(null); // pointless from here on
        setReconnecting(true);
      }}
      onClose={close}
    />
  );
}

function useUndo(onDone: () => void): UseMutationResult<void, Error, Undoable> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ numberId, testId }: Undoable) => numbersApi.undoTest(numberId, testId),
    onSuccess: () => {
      onDone();
      return qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
    },
    onError: (err) => {
      toast.error(apiErrorMessage(err, 'That was not saved. Try again.'));
      void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
    },
  });
}

type Step = 'start' | 'ask' | 'one' | 'unsure' | 'fail';

/**
 * Only a real message proves that a number receives. The ten minutes begin with "I have sent it", not when
 * this window opens, and only two ticks make a number red.
 */
function NumberTestDialog({
  number: n,
  undoable,
  setUndoable,
  undo,
  onReconnect,
  onClose,
}: {
  number: WhatsAppNumber;
  undoable: Undoable | null;
  setUndoable: (undoable: Undoable) => void;
  undo: ReturnType<typeof useUndo>;
  onReconnect: () => void;
  onClose: () => void;
}): JSX.Element {
  const qc = useQueryClient();
  const reader = useReader()(n);
  const canFix = useCanFix()(n);
  const { hideTest, ask, isAsking } = useNumberProblem();
  const outage = outageOf(n);
  const state = testState(n, reader);
  const [step, setStep] = useState<Step | null>(null);
  // An arrival is an answer to every step. "Late" and "theirs" are about somebody else's test.
  const view = state === 'arrived' ? 'ok' : (step ?? (state === 'waiting' || state === 'ask' ? state : 'start'));
  const title = useStepFocus(view);
  const undoButton = useRef<HTMLButtonElement>(null);
  // Before the browser takes the keyboard away from a button that goes.
  useLayoutEffect(() => {
    if (undoable || undoButton.current !== document.activeElement) return;
    title.current?.focus({ preventScroll: true });
  }, [undoable, title]);

  const { name } = reader;
  const phone = formatPhone(n.displayPhone).replaceAll(' ', '\u00a0');
  const isRed = isDoubted(outage);
  const stays = isRed
    ? `${name} stays marked red until a message arrives.`
    : `Nobody has been warned, and ${name} is not marked.`;

  const refetch = (): Promise<void> => qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
  const failed = (err: unknown): void => {
    toast.error(apiErrorMessage(err, 'That was not saved. Try again.'));
    void refetch();
  };
  const start = useMutation({
    mutationFn: () => numbersApi.startTest(n.id),
    onSuccess: async () => {
      await refetch();
      setStep(null);
    },
    onError: failed,
  });
  const answer = useMutation({
    mutationFn: ({ testId, ticks }: { testId: string; ticks: 'TWO_TICKS' | 'ONE_TICK' }) =>
      numbersApi.answerTest(n.id, testId, ticks),
    onSuccess: (_, { testId, ticks }) => {
      setStep(ticks === 'TWO_TICKS' ? 'fail' : 'one');
      if (ticks === 'TWO_TICKS') setUndoable({ testId, numberId: n.id, name });
      return refetch();
    },
    onError: failed,
  });
  const giveAnswer = (ticks: 'TWO_TICKS' | 'ONE_TICK'): void => {
    if (n.test && !answer.isPending) answer.mutate({ testId: n.test.id, ticks });
  };

  function close(): void {
    if (view === 'ok') hideTest(n, 'ARRIVED');
    onClose();
  }

  const heading = (text: string, below?: string): JSX.Element => (
    <DialogHeader>
      <DialogTitle ref={title} tabIndex={-1} className="outline-none">
        {text}
      </DialogTitle>
      <DialogDescription className={below ? undefined : 'sr-only'}>
        {below ?? `A test message for ${name}`}
      </DialogDescription>
    </DialogHeader>
  );
  const closeButton = (
    <Button variant="outline" onClick={close}>
      Close
    </Button>
  );
  const sent = (
    <Button busy={start.isPending} onClick={() => start.mutate()}>
      {start.isPending && <Loader2 className="animate-spin" />}
      {view === 'one' ? 'I have sent a new one' : 'I have sent it'}
    </Button>
  );

  function content(): JSX.Element {
    switch (view) {
      case 'ok':
        return (
          <>
            {heading(n.test!.isAgain ? `${name} receives again` : `${name} works`)}
            <p className="flex gap-2.5 text-pretty text-sm" role="status">
              <CircleCheck className="mt-0.5 h-[18px] w-[18px] flex-none text-[var(--brand)]" aria-hidden="true" />
              {n.test!.isAgain
                ? `A message arrived at ${clockTime(n.test!.arrivedAt!)}. The red mark is gone for everybody.`
                : `Your message arrived at ${clockTime(n.test!.arrivedAt!)}. It was just a quiet time.`}
            </p>
            <DialogFooter>
              <Button onClick={close}>Done</Button>
            </DialogFooter>
          </>
        );
      case 'waiting':
        return (
          <>
            {heading(`Is ${name} receiving?`)}
            <p className="flex items-center gap-2.5 text-sm font-medium" role="status">
              <Loader2 className="soft h-4 w-4 flex-none motion-safe:animate-spin" aria-hidden="true" />
              Waiting for your message until {clockTime(n.test!.waitUntil)}.
            </p>
            <p className="soft text-pretty text-[13px]">
              You can close this window. The result appears in the inbox.{isRed && ` ${stays}`}
            </p>
            <DialogFooter>{closeButton}</DialogFooter>
          </>
        );
      case 'ask':
        return (
          <>
            {heading(
              'Does your phone show two ticks?',
              `Your message to ${name} has not arrived here after ten minutes. Look at it on the phone you sent it from. The ticks stand beside the time.`,
            )}
            <div className="space-y-2">
              <Way
                icon={CheckCheck}
                title="Yes, two ticks"
                text={`WhatsApp delivered it. ${isRed ? `${name} stays marked red.` : 'We mark the number red for everybody.'}`}
                onClick={() => giveAnswer('TWO_TICKS')}
              />
              <Way
                icon={Check}
                title="No, one tick or a small clock"
                text="WhatsApp has not delivered it yet."
                onClick={() => giveAnswer('ONE_TICK')}
              />
              <Way
                icon={CircleHelp}
                title="I am not sure"
                text="We show you what to look for."
                onClick={() => setStep('unsure')}
              />
            </div>
          </>
        );
      case 'unsure':
        return (
          <>
            {heading('Look beside the time of your message', stays)}
            <ul className="space-y-3 text-sm">
              <Tick icon={Clock} title="A small clock" text="It has not left your phone. Check the internet there." />
              <Tick icon={Check} title="One tick" text="WhatsApp has it, but has not delivered it." />
              <Tick icon={CheckCheck} title="Two ticks, grey or blue" text="WhatsApp has delivered it." />
            </ul>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep('start')}>
                Send a new test
              </Button>
              <Button onClick={() => setStep('ask')}>Answer now</Button>
            </DialogFooter>
          </>
        );
      case 'one':
        return (
          <>
            {heading(
              'One tick: we do not know yet',
              `WhatsApp has not delivered your message. So we cannot say if ${name} works. ${stays}`,
            )}
            <Steps
              steps={[
                !hasPhone(n)
                  ? <>Check that you wrote to <b className="digits whitespace-nowrap font-semibold">{phone}</b>.</>
                  : reader.isManager
                    ? `Check that the phone ${phoneWith(n) || 'of this number'} is on and has internet.`
                    : `Ask ${reader.helpers} if the phone of this number is on and has internet.`,
                'Send a new message, best from another phone.',
              ]}
            />
            <Note>If the first one still arrives, you see it here.</Note>
            <DialogFooter>
              {closeButton}
              {sent}
            </DialogFooter>
          </>
        );
      case 'fail':
        return (
          <>
            {heading(
              `${name} is not receiving`,
              `WhatsApp delivered your test, but it did not arrive here. The number is now marked red for everybody${alsoTold(outage, reader)}.`,
            )}
            <Problem>
              Messages from customers may be missing here.{' '}
              {reader.isManager
                ? hasPhone(n) && `Look on the phone ${phoneWith(n)} first, so nobody waits.`
                : outage && whoActs(n, { ...outage, email: null }, reader)}
            </Problem>
            <DialogFooter>
              {/* On a phone its place stays, or the buttons above would move under the finger. */}
              <Button
                ref={undoButton}
                variant="ghost"
                className={cn('sm:mr-auto', !undoable && 'invisible sm:hidden')}
                busy={undo.isPending}
                onClick={() => undoable && undo.mutate(undoable, { onSuccess: () => setStep(null) })}
              >
                Undo
              </Button>
              <Button variant="outline" onClick={() => setStep('start')}>
                Test again
              </Button>
              {canFix && (
                <Button onClick={onReconnect}>Reconnect</Button>
              )}
              {!reader.isManager && outage?.canAsk && (
                <Button
                  busy={isAsking}
                  onClick={() => {
                    title.current?.focus(); // the button goes
                    ask(n);
                  }}
                >
                  Ask them to look
                </Button>
              )}
            </DialogFooter>
          </>
        );
      default:
        return (
          <>
            {heading(
              isRed ? `Test ${name} again` : `Is ${name} still receiving?`,
              isRed ? stays : 'The connection looks fine from here. Only a real message can prove it.',
            )}
            <Steps
              steps={[
                hasPhone(n) ? 'Take another phone, not the one with this number.' : 'Take any phone with WhatsApp.',
                <>
                  Send any WhatsApp message to <b className="digits whitespace-nowrap font-semibold">{phone}</b>.
                </>,
                'Press “I have sent it”. Then we wait ten minutes for it.',
              ]}
            />
            <div>
              <More title="I have no other phone">
                Ask anybody with WhatsApp to write to this number: a colleague, a friend or a customer you are talking
                to. Every message counts, and the warning goes away as soon as one arrives.
              </More>
              {!isRed && n.quiet && (
                <More title="Why do I see this?">
                  We count the customers who wrote on the same weekday and at the same time in the last four weeks. We
                  only warn if at least 7 wrote in each of those weeks, and nobody has now.
                </More>
              )}
            </div>
            <DialogFooter>
              {closeButton}
              {sent}
            </DialogFooter>
          </>
        );
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-md" onOpenAutoFocus={startOnTitle}>
        {content()}
      </DialogContent>
    </Dialog>
  );
}

function Tick({ icon: Icon, title, text }: { icon: typeof Clock; title: string; text: string }): JSX.Element {
  return (
    <li className="flex gap-3">
      <Icon className="soft mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
      <span className="min-w-0">
        <b className="block font-semibold">{title}</b>
        <span className="soft">{text}</span>
      </span>
    </li>
  );
}

function More({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <details className="group/more text-[13px]">
      <summary className="touch-target -mx-2 flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 py-1.5 font-medium [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="h-3.5 w-3.5 group-open/more:rotate-90 motion-safe:transition-transform"
          aria-hidden="true"
        />
        {title}
      </summary>
      <p className="soft text-pretty pb-1.5 pl-5">{children}</p>
    </details>
  );
}
