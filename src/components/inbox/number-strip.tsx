'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  CircleCheck,
  CircleHelp,
  Clock,
  Info,
  LoaderCircle,
  MessageCircle,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AlertStrip, useAlertNotice } from '@/components/inbox/alert-strip';
import { Strip } from '@/components/inbox/strip';
import { ReconnectDialog } from '@/components/numbers/reconnect-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { listOf } from '@/lib/format';
import { freeStrip } from '@/lib/free-replies';
import { useFirstSteps } from '@/lib/hooks/use-first-steps';
import { useFocusWhenLost } from '@/lib/hooks/use-focus-when-lost';
import { useFreeActions, useFreeReplies } from '@/lib/hooks/use-free-replies';
import { loadChat } from '@/lib/joined';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useMedia } from '@/lib/hooks/use-media';
import { useCanFix, useNumberProblem, useOtherManagers, useReader } from '@/lib/hooks/use-number-problems';
import { useNow } from '@/lib/hooks/use-now';
import {
  fixLabel,
  gapBesides,
  gapWords,
  isDoubted,
  isFetched,
  isQuiet,
  isShort,
  isShutOut,
  isWorking,
  lostMeaning,
  lostShort,
  lostTitle,
  outageOf,
  quietWords,
  testComesFirst,
  testLabel,
  testNotice,
  testWords,
  whoActs,
  type TestState,
} from '@/lib/number-problems';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { ONE_COLUMN, useUiStore } from '@/lib/stores/ui.store';
import type { FreeReplies, NumberGap, NumberOutage, WhatsAppNumber } from '@/types/api';

export { ShortLine } from '@/components/inbox/strip';

/**
 * The strip above the inbox: a number stopped working, works again and customers may still wait, is quiet at
 * an unusual time, or has few or no free replies left. Only ever one, the most urgent. The open chat says it about its own number, above the reply box.
 */
export function NumberStrip(): JSX.Element {
  const qc = useQueryClient();
  const numbers = useNumbers().data ?? [];
  const openId = useInboxStore((s) => s.selectedConversationId);
  const typing = useInboxStore((s) => s.isWriting);
  const now = useNow();
  const phone = useMedia(ONE_COLUMN);
  const readerOf = useReader();
  const region = useRef<HTMLDivElement>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const notice = useAlertNotice();
  const steps = useFirstSteps();
  // The first steps offer the same, when they are on the screen.
  const isOffered = steps.state === 'OPEN' && !openId && !!steps.list?.some((s) => s.id === 'alerts' && !s.isDone);
  const alertNotice = notice === 'ask' && isOffered ? null : notice;
  const open = useQuery({
    queryKey: ['conversation', openId],
    queryFn: () => loadChat(qc, openId!),
    enabled: !!openId,
  }).data;
  const here = open?.status === 'OPEN' ? numbers.find((n) => n.id === open.whatsappNumberId) : undefined;
  const saidThere = !!here && !isWorking(here);

  const lost = numbers
    .flatMap((number) => {
      const outage = outageOf(number);
      return outage && !isShort(outage, now) ? [{ number, outage }] : [];
    })
    .sort((a, b) => b.outage.since.localeCompare(a.outage.since)); // the newest is the one people do not know yet
  const shown = lost.find(({ number, outage }) => !outage.isHidden && !(saidThere && number === here));
  const back = numbers
    .filter((n) => n.gap && !n.gap.isHidden && n.isConnected && n.isActive)
    .sort((a, b) => b.gap!.to.localeCompare(a.gap!.to))[0];
  // A red strip about the same number already says it.
  const tests = numbers.flatMap((number) => {
    const outage = outageOf(number);
    const notice = testNotice(number, readerOf(number));
    return notice && !(outage && !outage.isHidden) && !(saidThere && number === here) ? [{ number, notice }] : [];
  });
  const testOf = (...order: TestState[]): (typeof tests)[number] | undefined =>
    order.flatMap((s) => tests.filter((t) => t.notice === s))[0];
  const tested = testOf('ask', 'arrived', 'waiting');
  const late = testOf('late');
  const quiet = saidThere ? undefined : numbers.find((n) => isQuiet(n, readerOf(n)) && !n.quiet!.isHidden);
  const fixed = numbers.find((n) => n.id === fixing);
  const { of: freeOf } = useFreeReplies();
  // The open chat says it above the reply box, where people can still write.
  const freeHere = open?.canReply ? here : undefined;
  const isFreeSaid = !!freeHere && ['OUT', 'REFUSED'].includes(freeOf(freeHere)?.state ?? '');
  const freeIn = (state: FreeReplies['state']): { number: WhatsAppNumber; free: FreeReplies } | undefined =>
    numbers.flatMap((number) => {
      const free = number.isActive && number.isConnected && readerOf(number).isManager ? freeOf(number) : null;
      return free?.state === state && !free.isHidden && !(isFreeSaid && number === freeHere) ? [{ number, free }] : [];
    })[0];
  const refused = freeIn('REFUSED');
  const ending = freeIn('OUT') ?? freeIn('ENDING');

  /** What was pressed is gone, so the keyboard goes on from here. */
  const stay = (): void => region.current?.focus();
  const stayIfLost = useFocusWhenLost(stay);

  // One notice at a time is enough on a phone, and none more while somebody writes there.
  const isCrowded = phone && !!openId && (saidThere || isFreeSaid);
  const test = tested ?? (back ? undefined : late);
  const calm = isCrowded ? null : refused ? (
    <Free key={`${refused.number.id} refused`} {...refused} onGone={stay} />
  ) : test ? (
    <Tested key={`${test.number.test!.id} ${test.notice}`} {...test} onGone={stay} />
  ) : back ? (
    <Back key={`${back.gap!.id} ${back.gap!.result}`} number={back} gap={back.gap!} onGone={stay} />
  ) : quiet ? (
    <Quiet key={`${quiet.id} ${quiet.quiet!.since}`} number={quiet} onGone={stay} />
  ) : ending ? (
    <Free key={`${ending.number.id} ${ending.free.state}`} {...ending} onGone={stay} />
  ) : null;
  // How alerts reach this person is the least urgent.
  const aboutAlerts = !shown && !calm && !isCrowded && alertNotice;
  return (
    <div
      ref={region}
      data-notices
      tabIndex={-1}
      className="flex-none outline-none"
      {...((shown || calm || aboutAlerts) && {
        role: 'region',
        'aria-label': aboutAlerts ? 'About your alerts' : 'About your numbers',
      })}
    >
      {shown && !(isCrowded && typing) ? (
        <Lost
          key={`${shown.outage.id} ${shown.outage.cause}`}
          {...shown}
          others={lost.map((l) => l.number).filter((n) => n !== shown.number)}
          onFix={() => setFixing(shown.number.id)}
          onGone={stay}
        />
      ) : shown ? null : (
        (calm ?? (aboutAlerts && <AlertStrip notice={aboutAlerts} onGone={stay} />))
      )}
      {fixed && (
        <ReconnectDialog
          number={fixed}
          onClose={() => {
            setFixing(null);
            stayIfLost(); // its button is gone when it worked
          }}
        />
      )}
    </div>
  );
}

function Lost({
  number,
  outage,
  others,
  onFix,
  onGone,
}: {
  number: WhatsAppNumber;
  outage: NumberOutage;
  others: WhatsAppNumber[];
  onFix: () => void;
  onGone: () => void;
}): JSX.Element {
  const readerOf = useReader();
  const canFix = useCanFix();
  const { hide, ask, isAsking } = useNumberProblem();
  const setTesting = useUiStore((s) => s.setTesting);
  const reader = readerOf(number);
  const testFirst = testComesFirst(number, reader);
  const test = isDoubted(outage) && (
    <button type="button" className="pill" data-quiet={testFirst ? undefined : ''} onClick={() => setTesting(number.id)}>
      {testLabel(number, reader)}
    </button>
  );
  const names = others.map((n) => readerOf(n).name);
  const text = [
    lostMeaning(number, outage, reader),
    whoActs(number, outage, reader),
    number.gap && gapBesides(number.gap, reader),
    names.length > 0 && `${listOf(names, 'and')} ${names.length > 1 ? 'do' : 'does'} not work either.`,
  ];
  return (
    <Strip
      isBad
      icon={TriangleAlert}
      title={`${lostTitle(number, outage, reader)}.`}
      short={lostShort(number, reader)}
      text={text.filter(Boolean).join(' ')}
      hideLabel={`Hide this for ${reader.name}. It stays marked in the sidebar`}
      onHide={() => {
        hide(number, outage.id, outage.cause);
        onGone();
      }}
    >
      {testFirst && test}
      {canFix(number) && (
        <button type="button" className="pill" data-quiet={testFirst ? '' : undefined} onClick={onFix}>
          {fixLabel(number)}
        </button>
      )}
      {!reader.isManager && outage.canAsk && !isShutOut(number, reader) && (
        <button
          type="button"
          className="pill"
          disabled={isAsking}
          onClick={() => {
            ask(number);
            onGone();
          }}
        >
          Ask them to look
        </button>
      )}
      {!testFirst && test}
    </Strip>
  );
}

function Tested({
  number,
  notice,
  onGone,
}: {
  number: WhatsAppNumber;
  notice: Exclude<TestState, 'theirs'>;
  onGone: () => void;
}): JSX.Element {
  const reader = useReader()(number);
  const { hideTest } = useNumberProblem();
  const setTesting = useUiStore((s) => s.setTesting);
  return (
    <Strip
      icon={{ waiting: LoaderCircle, ask: CircleHelp, late: CircleHelp, arrived: CircleCheck }[notice]}
      isBusy={notice === 'waiting'}
      {...testWords(number, notice, reader)}
      {...(notice === 'late' && {
        hideLabel: `Hide this for ${reader.name}`,
        onHide: () => {
          hideTest(number, 'LATE');
          onGone();
        },
      })}
    >
      {notice === 'arrived' ? (
        <button
          type="button"
          className="pill"
          onClick={() => {
            hideTest(number, 'ARRIVED');
            onGone();
          }}
        >
          Got it
        </button>
      ) : (
        <button type="button" className="pill" onClick={() => setTesting(number.id)}>
          {testLabel(number, reader)}
        </button>
      )}
    </Strip>
  );
}

function Quiet({ number, onGone }: { number: WhatsAppNumber; onGone: () => void }): JSX.Element {
  const reader = useReader()(number);
  const { hideQuiet } = useNumberProblem();
  const setTesting = useUiStore((s) => s.setTesting);
  return (
    <Strip
      icon={Clock}
      {...quietWords(number, reader)}
      hideLabel="It is fine, hide this today"
      onHide={() => {
        hideQuiet(number);
        onGone();
      }}
    >
      <button type="button" className="pill" onClick={() => setTesting(number.id)}>
        Check it
      </button>
    </Strip>
  );
}

function Free({ number, free, onGone }: { number: WhatsAppNumber; free: FreeReplies; onGone: () => void }): JSX.Element | null {
  const words = freeStrip(free, useReader()(number));
  const { hide } = useFreeActions();
  const setFreeOf = useUiStore((s) => s.setFreeOf);
  if (!words) return null;
  const isBad = free.state === 'REFUSED';
  return (
    <Strip
      isBad={isBad}
      icon={isBad ? TriangleAlert : MessageCircle}
      {...words}
      onHide={() => {
        hide(number, free.state);
        onGone();
      }}
    >
      <button type="button" className="pill" onClick={() => setFreeOf(number.id)}>
        See what to do
      </button>
    </Strip>
  );
}

function Back({ number, gap, onGone }: { number: WhatsAppNumber; gap: NumberGap; onGone: () => void }): JSX.Element {
  const reader = useReader()(number);
  const managers = useOtherManagers();
  const { hide, giveCheck, checked, isSaving } = useNumberProblem();
  const { title, text, short } = gapWords(number, gap, reader);
  const close = (): void => {
    hide(number, gap.id, gap.result);
    onGone();
  };
  const gotIt = (
    <button type="button" className="pill" onClick={close}>
      Got it
    </button>
  );
  const isMissing = gap.result === 'NOT_SHARED' || gap.result === 'NOTHING';
  const canCheck = isMissing && reader.isManager && (!!number.phoneApp || number.provider === 'UNOFFICIAL');
  const mine = gap.checkerId === reader.userId;

  /** The pressed button makes room for another one, or none. */
  const done = (_: void): void => onGone();
  const hasChosen = useRef(false);

  function showThem(): void {
    useInboxStore.setState({ selectedConversationId: null, numberFilter: number.id, scope: 'needs-reply', search: '' });
    close();
  }

  return (
    <Strip
      icon={gap.result === 'FETCHING' ? LoaderCircle : isFetched(gap) ? CircleCheck : Info}
      isBusy={gap.result === 'FETCHING'}
      title={title}
      short={short}
      text={text}
      // Who has to look on the phone closes it by doing that.
      {...(gap.result === 'FETCHING' || gap.waiting > 0 || canCheck
        ? !(canCheck && mine) && { hideLabel: `Hide this for ${reader.name}`, onHide: close }
        : {})}
    >
      {gap.result === 'FETCHING' ? null : canCheck ? (
        mine ? (
          <>
            <button type="button" className="pill" disabled={isSaving} onClick={() => done(checked(number, gap))}>
              I have checked the phone
            </button>
            {managers.length === 1 && (
              <button type="button" className="pill" data-quiet disabled={isSaving} onClick={() => done(giveCheck(number, gap, managers[0]!))}>
                Ask {managers[0]!.name} instead
              </button>
            )}
            {managers.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="pill" data-quiet disabled={isSaving}>
                    Ask somebody else <ChevronDown />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  onCloseAutoFocus={(e) => {
                    if (!hasChosen.current) return;
                    hasChosen.current = false;
                    e.preventDefault(); // the menu's button makes room too
                    onGone();
                  }}
                >
                  {managers.map((m) => (
                    <DropdownMenuItem
                      key={m.userId}
                      onSelect={() => {
                        hasChosen.current = true;
                        giveCheck(number, gap, m);
                      }}
                    >
                      {m.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        ) : (
          <button type="button" className="pill" disabled={isSaving} onClick={() => done(giveCheck(number, gap, 'me'))}>
            I do it
          </button>
        )
      ) : isFetched(gap) && gap.waiting > 0 ? (
        <button type="button" className="pill" onClick={showThem}>
          Show them
        </button>
      ) : (
        gotIt
      )}
    </Strip>
  );
}
