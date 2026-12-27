'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import { Plus, RotateCcw, Search, Settings } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { OutsideLink } from '@/components/approved/outside-link';
import { NumberTag } from '@/components/ui/number-mark';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { loadProblem } from '@/lib/api/errors';
import { APPROVED_PAGE, comingDay, needingYou, PRICES } from '@/lib/approved';
import { useApproved } from '@/lib/hooks/use-approved';
import { useReader } from '@/lib/hooks/use-number-problems';
import type { ApprovedForChat, UsableMessage, WhatsAppNumber } from '@/types/api';
import type { FirstPurpose } from './first-questions';

/** With fewer, looking is quicker than typing. */
const SEARCH_FROM = 7;

const chargeOf = ({ isAdvertising, turns, changesAt }: UsableMessage, now: number): string =>
  isAdvertising
    ? 'Meta charges for this message. Costs more, as advertising.'
    : turns
      ? `Meta charges for this message. Costs more ${comingDay(changesAt, now) ? `from ${comingDay(changesAt, now)}` : 'soon'}.`
      : 'Meta charges for this message.';

const BLOCKED: Record<NonNullable<UsableMessage['block']>, string> = {
  US: 'Not for this customer: WhatsApp delivers no advertising in the United States.',
  TOO_SOON: 'Not today: WhatsApp held back advertising to this customer.',
};

interface Props {
  number: WhatsAppNumber;
  usable: UseQueryResult<ApprovedForChat>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  chosenId?: string;
  /** Nobody wrote yet, so what the message says about them has to be true. */
  isFirst: boolean;
  onPick: (message: UsableMessage) => void;
  /** They said whether the customer asked for it, and no message was chosen since. Then only those that fit are here. */
  answer?: FirstPurpose | null;
  /** After it closed: the keyboard goes on in the message. */
  onPicked: () => void;
  onMake: () => void;
  children: React.ReactNode;
}

/** Choose an approved message. Nothing is sent by choosing. */
export function ApprovedPicker({ isOpen, onOpenChange, children, onPicked, ...list }: Props): JSX.Element {
  const isPicked = useRef(false);
  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label={`Approved messages for ${list.number.displayName}`}
        className="picker thin-scroll"
        onOpenAutoFocus={(e) => {
          if (matchMedia('(min-width: 761px)').matches) return;
          e.preventDefault(); // the keyboard would cover the list
          (e.currentTarget as HTMLElement).focus();
        }}
        onCloseAutoFocus={(e) => {
          if (!isPicked.current) return;
          isPicked.current = false;
          e.preventDefault();
          onPicked();
        }}
        onKeyDown={walk}
      >
        <List
          {...list}
          onPick={(m) => {
            isPicked.current = true;
            list.onPick(m);
            onOpenChange(false);
          }}
          onMake={() => {
            isPicked.current = true; // a window opens, which holds the keyboard
            onOpenChange(false);
            list.onMake();
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** The arrow keys go through the rows, as in a menu. */
function walk(e: React.KeyboardEvent<HTMLElement>): void {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step || e.nativeEvent.isComposing) return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('.menu-item')];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  const next = at < 0 && step < 0 ? rows.length - 1 : at + step;
  e.preventDefault();
  if (next < 0) e.currentTarget.querySelector<HTMLElement>('input')?.focus();
  else rows[next % rows.length]?.focus();
}

function List({
  number,
  usable,
  chosenId,
  isFirst,
  answer,
  onPick,
  onMake,
}: Pick<Props, 'number' | 'usable' | 'chosenId' | 'isFirst' | 'answer' | 'onPick' | 'onMake'>): JSX.Element {
  const [search, setSearch] = useState('');
  const { isManager, helpers, now } = useReader()(number);
  const all = useApproved(isManager).data;
  const { data } = usable;
  const head = (
    <div className="menu-title">
      Approved for <NumberTag number={number} />
    </div>
  );
  if (!data) {
    return usable.isError ? (
      <>
        {head}
        <p className="menu-note" role="alert">
          Approved messages did not load. {loadProblem(usable.error)}
        </p>
        <button type="button" className="menu-item" onClick={() => void usable.refetch()}>
          <RotateCcw /> Try again
        </button>
      </>
    ) : (
      <>
        {head}
        <div role="status" aria-label="Loading" className="picker-loading">
          {[70, 90, 55, 82].map((w) => (
            <div key={w} style={{ width: `${w}%` }} />
          ))}
        </div>
      </>
    );
  }
  const words = search.trim().toLowerCase();
  const fitting = data.messages.filter((m) => m.purpose === answer);
  const isNarrow = !!answer && fitting.some((m) => !m.block); // with none that fits, another one is the way on
  const messages = isNarrow ? fitting : data.messages;
  const found = messages.filter((m) => `${m.name} ${m.text}`.toLowerCase().includes(words));
  const waiting = isNarrow ? [] : data.waiting.filter((name) => name.toLowerCase().includes(words));
  const needing = all ? needingYou({ ...all, accounts: all.accounts.filter((a) => a.wabaId === number.wabaId) }) : 0;
  return (
    <>
      {head}
      {isFirst && found.length > 0 && <p className="menu-note">Choose one that is true for this person.</p>}
      {messages.length >= SEARCH_FROM && (
        <label className="picker-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            value={search}
            placeholder="Search"
            aria-label="Search approved messages"
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      )}
      {found.map((m) => (
        <button
          key={m.id}
          type="button"
          className="menu-item picker-row"
          aria-current={m.id === chosenId || undefined}
          aria-disabled={m.block ? true : undefined}
          onClick={() => !m.block && onPick(m)}
        >
          <b className="cut" dir="auto">
            {m.name}
          </b>
          <span className="two-lines" dir="auto">
            {m.text}
          </span>
          <span className="charge">{m.block ? BLOCKED[m.block] : chargeOf(m, now)}</span>
        </button>
      ))}
      {found.length === 0 && (
        <p className="menu-note" role="status">
          {words ? 'Nothing found. Try another word.' : 'None is ready to send yet.'}
        </p>
      )}
      {waiting.length > 0 && (
        <>
          <div className="menu-line" />
          <div className="menu-title">Waiting for WhatsApp, up to 24 hours</div>
          {waiting.map((name) => (
            <p key={name} className="menu-note cut" dir="auto">
              {name}
            </p>
          ))}
        </>
      )}
      <div className="menu-line" />
      {isManager ? (
        <>
          <button type="button" className="menu-item" onClick={onMake}>
            <Plus /> New approved message…
          </button>
          <Link className="menu-item" href={APPROVED_PAGE}>
            <Settings /> See all
            {needing > 0 && <span className="hint">{needing === 1 ? '1 needs you' : `${needing} need you`}</span>}
          </Link>
        </>
      ) : (
        <p className="menu-note">Nothing fits? Ask {helpers} for a new one.</p>
      )}
      <p className="menu-note">
        <OutsideLink href={PRICES}>Meta’s prices</OutsideLink>
      </p>
    </>
  );
}
