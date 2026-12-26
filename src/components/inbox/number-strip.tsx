'use client';

import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronUp,
  CircleCheck,
  CircleHelp,
  Clock,
  Info,
  LoaderCircle,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ReconnectDialog } from '@/components/numbers/reconnect-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { conversationsApi } from '@/lib/api/endpoints';
import { listOf } from '@/lib/format';
import { useFocusWhenLost } from '@/lib/hooks/use-focus-when-lost';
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
  type ShortText,
  type TestState,
} from '@/lib/number-problems';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { ONE_COLUMN, useUiStore } from '@/lib/stores/ui.store';
import type { NumberGap, NumberOutage, WhatsAppNumber } from '@/types/api';

/**
 * The strip above the inbox: a number stopped working, works again and customers may still wait, or is quiet at
 * an unusual time. Only ever one, the most urgent. The open chat says it about its own number, above the reply box.
 */
export function NumberStrip(): JSX.Element {
  const numbers = useNumbers().data ?? [];
  const openId = useInboxStore((s) => s.selectedConversationId);
  const typing = useInboxStore((s) => s.isWriting);
  const now = useNow();
  const phone = useMedia(ONE_COLUMN);
  const readerOf = useReader();
  const region = useRef<HTMLDivElement>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const open = useQuery({
    queryKey: ['conversation', openId],
    queryFn: () => conversationsApi.get(openId!),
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
  // Notices on top move down with the page, or they would cover the buttons above the chat.
  useEffect(() => {
    const page = document.documentElement.style;
    const watcher = new ResizeObserver(([entry]) => page.setProperty('--strip', `${entry!.contentRect.height}px`));
    watcher.observe(region.current!);
    return () => {
      watcher.disconnect();
      page.removeProperty('--strip');
    };
  }, []);

  /** What was pressed is gone, so the keyboard goes on from here. */
  const stay = (): void => region.current?.focus();
  const stayIfLost = useFocusWhenLost(stay);

  // One notice at a time is enough on a phone, and none more while somebody writes there.
  const isCrowded = phone && !!openId && saidThere;
  const test = tested ?? (back ? undefined : late);
  const calm = isCrowded ? null : test ? (
    <Tested key={`${test.number.test!.id} ${test.notice}`} {...test} onGone={stay} />
  ) : back ? (
    <Back key={`${back.gap!.id} ${back.gap!.result}`} number={back} gap={back.gap!} onGone={stay} />
  ) : quiet ? (
    <Quiet key={`${quiet.id} ${quiet.quiet!.since}`} number={quiet} onGone={stay} />
  ) : null;
  return (
    <div
      ref={region}
      data-notices
      tabIndex={-1}
      className="flex-none outline-none"
      {...((shown || calm) && { role: 'region', 'aria-label': 'About your numbers' })}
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
        calm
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
    whoActs(outage, reader),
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
      {!reader.isManager && outage.canAsk && (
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

export function ShortLine({ text: [name, text] }: { text: ShortText }): JSX.Element {
  return (
    <span className="short">
      {name && <span className="cut">{name}</span>}
      <span>{text}</span>
    </span>
  );
}

/** In an open chat on a phone it is one line, which opens. */
function Strip({
  isBad,
  isBusy,
  icon: Icon,
  title,
  short,
  text,
  hideLabel,
  onHide,
  children,
}: {
  isBad?: boolean;
  isBusy?: boolean;
  icon: LucideIcon;
  title: string;
  short: ShortText;
  text: string;
  hideLabel?: string;
  onHide?: () => void;
  children: React.ReactNode;
}): JSX.Element {
  const isPhone = useMedia(ONE_COLUMN);
  const isChatOpen = useInboxStore((s) => !!s.selectedConversationId);
  const isFolded = isPhone && isChatOpen;
  const [isOpen, setOpen] = useState(false);
  useEffect(() => {
    if (!isFolded) setOpen(false);
  }, [isFolded]);
  const strip = useRef<HTMLDivElement>(null);
  // It can go by itself, with the keyboard on one of its buttons.
  useLayoutEffect(() => {
    const { current } = strip;
    const notices = current?.closest<HTMLElement>('[data-notices]');
    return () => {
      if (current?.contains(document.activeElement)) notices?.focus();
    };
  }, []);
  const icon = <Icon className={isBusy ? 'motion-safe:animate-spin' : undefined} aria-hidden="true" />;
  const bad = isBad ? '' : undefined;
  return (
    <div ref={strip} role={isBad ? 'alert' : 'status'}>
      {isFolded && (
        <button
          type="button"
          className="strip-line"
          data-bad={bad}
          aria-expanded={isOpen}
          onMouseDown={(e) => e.preventDefault()} // the cursor stays in the reply box
          onClick={() => setOpen(!isOpen)}
        >
          {icon}
          <ShortLine text={short} />
          {isOpen ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </button>
      )}
      {(!isFolded || isOpen) && (
        <div className="strip" data-bad={bad} data-opened={isFolded ? '' : undefined}>
          {icon}
          <p>
            <b>{title}</b> {text}
          </p>
          <div className="strip-buttons">{children}</div>
          {onHide && (
            <IconButton label={hideLabel!} onClick={onHide}>
              <X className="h-4 w-4" />
            </IconButton>
          )}
        </div>
      )}
    </div>
  );
}
