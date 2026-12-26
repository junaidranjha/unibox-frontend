'use client';

import { Ellipsis } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { comingDay, dateWords, dayWords, doneBy, refusalWords, stateWords, rowId, whenWords } from '@/lib/approved';
import { piecesOf } from '@/lib/approved-text';
import { clockTime } from '@/lib/format';
import type { ApprovedMessage } from '@/types/api';

export interface ApprovedActions {
  /** Read, fix or change it. */
  edit: () => void;
  copy: () => void;
  allow: () => void;
  stop: () => void;
  checkAgain: () => void;
  remove: () => void;
}

const EDIT: Partial<Record<ApprovedMessage['state'], string>> = {
  draft: 'Read and send to WhatsApp…',
  refused: 'Fix it…',
  decide: 'Change the text…',
};
const OVER: ApprovedMessage['state'][] = ['off', 'gone', 'archived'];

interface Props extends ApprovedActions {
  message: ApprovedMessage;
  now: number;
  /** Something about this message is being saved. */
  busy: boolean;
  /** Nobody else is in the workspace, so it was this person. */
  isAlone: boolean;
}

export function ApprovedRow({ message: m, now, busy, isAlone, ...on }: Props): JSX.Element {
  const { text, short } = stateWords(m, now);
  const isOver = OVER.includes(m.state);
  return (
    <li id={rowId(m.id)} tabIndex={-1} className="approved-row">
      <div>
        <h3>{m.name}</h3>
        <p className="text" dir="auto">
          {piecesOf(m.text).map((piece, i) => (piece.blank ? <b key={i}>{piece.text}</b> : piece.text))}
        </p>
        {m.purpose === 'ASK_NUMBER' && <p className="text">With WhatsApp’s button “Share Contact Info”</p>}
        <Why message={m} now={now} busy={busy} isAlone={isAlone} {...on} />
      </div>
      <span className="approved-state" data-state={m.state}>
        {short ? (
          <>
            <span className="phone-hidden">{text}</span>
            <span className="phone-only">{short}</span>
          </>
        ) : (
          text
        )}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label={`More for ${m.name}`} className="touch-target">
            <Ellipsis className="h-4 w-4" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {EDIT[m.state] && <DropdownMenuItem onSelect={on.edit}>{EDIT[m.state]}</DropdownMenuItem>}
          <DropdownMenuItem onSelect={on.copy}>{isOver ? 'Make a new one…' : 'Make a copy…'}</DropdownMenuItem>
          {m.allowed && m.state === 'ready' && (
            <DropdownMenuItem onSelect={on.stop}>{stopWords(m, now)}</DropdownMenuItem>
          )}
          {m.state !== 'sending' && ( // nobody knows yet whether there is something to delete
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem danger onSelect={on.remove}>
                Delete…
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** Before the change it only says what happens then. */
function stopWords(m: ApprovedMessage, now: number): string {
  if (m.isAdvertising) return 'Stop using it';
  const day = comingDay(m.changesAt, now);
  return day ? `Stop using it from ${day}` : 'Stop using it when it is advertising';
}

/** What is going on with it, and what can be done. */
function Why({ message: m, now, busy, isAlone, ...on }: Props): JSX.Element | null {
  const act = (text: string, run: () => void): JSX.Element => (
    <Button variant="outline" busy={busy} onClick={run}>
      {text}
    </Button>
  );
  const check = m.newCheck && act('Ask WhatsApp to check again…', on.checkAgain);
  const opened = m.opened && (
    <p className="why">
      Opened {whenWords(m.opened.at, now)} by {isAlone ? 'you' : doneBy(m.opened)}. If WhatsApp agrees, this changes here. A
      no is only shown in Meta’s Business Support.
    </p>
  );
  const day = comingDay(m.changesAt, now);
  const date = m.changesAt && (day === 'tomorrow' ? dateWords(m.changesAt, now) : day);
  const allowed = m.allowed && ` ${doneBy(m.allowed)} allowed it ${dayWords(m.allowed.at, now)}.`;

  switch (m.state) {
    case 'decide':
      return (
        <>
          <p className="why">
            {m.purpose === 'FIRST_MESSAGE'
              ? 'WhatsApp approved this message as advertising.'
              : 'WhatsApp approved this message, but counts it as advertising.'}{' '}
            Some people turn advertising off and will not get it. Your team can’t use it until you decide.
          </p>
          <div className="approved-buttons">
            {act('Use it anyway', on.allow)}
            {act('Change the text…', on.edit)}
            {check}
          </div>
          {opened}
        </>
      );
    case 'turns':
      return (
        <>
          <p className="why">
            {date
              ? `From ${date} WhatsApp counts this message as advertising. It costs more then, and some people will not get it. Your team can use it ${day === 'tomorrow' ? 'today' : 'until then'}.`
              : 'WhatsApp will soon count this message as advertising, and did not say on which day. It costs more then, and some people will not get it. Your team can use it until then.'}{' '}
            After that nobody can, until you decide.
          </p>
          <div className="approved-buttons">
            {act('Use it anyway', on.allow)}
            {act('Make a changed copy…', on.copy)}
            {check}
          </div>
          {opened}
        </>
      );
    case 'ends':
      return (
        <>
          <p className="why">
            <b>{date ? `From ${date}` : 'Soon'} WhatsApp refuses this message.</b> It takes the text for one with a sign-in
            code. Your team can use it until then.
          </p>
          <div className="approved-buttons">{act('Make a changed copy…', on.copy)}</div>
        </>
      );
    case 'refused': {
      const { why, fix } = refusalWords(m.refusal);
      return (
        <>
          <p className="why">
            <b data-bad>{why}</b> {fix}
          </p>
          <div className="approved-buttons">{act('Fix it…', on.edit)}</div>
        </>
      );
    }
    case 'off':
      return (
        <>
          <p className="why">
            {m.pauses === 2 ? (
              <>
                <b data-bad>Switched off by WhatsApp after the third pause.</b> Too many people blocked or reported it, or did
                not read it.
              </>
            ) : (
              <>
                <b data-bad>Switched off by WhatsApp.</b> This happens when too many people block or report a message, or do
                not read it.
              </>
            )}{' '}
            Nobody can send it any more. Make a new one with a different text.
          </p>
          <div className="approved-buttons">{act('Make a new one…', on.copy)}</div>
        </>
      );
    case 'archived':
      return (
        <>
          <p className="why">
            <b data-bad>Nobody used it for a year, so WhatsApp put it away.</b> Nobody can send it now, and WhatsApp deletes it
            after 28 days. If you still need it, make a new one with a different text.
          </p>
          <div className="approved-buttons">{act('Make a new one…', on.copy)}</div>
        </>
      );
    case 'gone':
      return (
        <>
          <p className="why">
            <b data-bad>WhatsApp no longer has this message.</b> It may have been deleted in Meta’s WhatsApp Manager. Nobody can
            send it any more.
          </p>
          <div className="approved-buttons">{act('Make a new one…', on.copy)}</div>
        </>
      );
    case 'paused':
      return (
        <p className="why">
          <b>Paused by WhatsApp{m.pausedUntil ? ` until ${pauseEnd(m.pausedUntil, now)}` : ''}.</b> Several people blocked or
          reported it, or did not read it.{' '}
          {m.pausedUntil
            ? 'It starts again by itself.'
            : 'WhatsApp did not say until when. If it is still paused tomorrow, look at it in Meta’s WhatsApp Manager.'}{' '}
          The first pause takes 3 hours, the second 6. The third time WhatsApp switches it off.
        </p>
      );
    case 'draft':
      return (
        <>
          <p className="why">
            <DraftWords purpose={m.purpose} /> Read it, change what you like, then send it to WhatsApp. The answer can take up
            to 24 hours, so do it before you need it.
          </p>
          <div className="approved-buttons">{act('Read and send to WhatsApp…', on.edit)}</div>
        </>
      );
    case 'sending':
      return (
        <p className="why">
          WhatsApp did not answer when we sent it. We look every few minutes whether it has this message. You need not send it
          again.
        </p>
      );
    case 'waiting':
      return (
        <p className="why">
          {m.sentAt && `Sent ${whenWords(m.sentAt, now)}. `}This can take up to 24 hours. You can’t use it before.
        </p>
      );
    case 'ready': {
      const isComing = !m.isAdvertising && !!m.allowed && !!m.newCheck;
      if (!isComing && !m.isAdvertising) return null;
      return (
        <>
          <p className="why">
            {isComing ? (
              <>
                <b>Costs more {date ? `from ${date}` : 'soon'}, as advertising.</b>
                {allowed}
              </>
            ) : (
              <>
                <b>Advertising, costs more.</b>
                {allowed} Some people turn advertising off and will not get it.
              </>
            )}
          </p>
          {(isComing || check) && (
            <div className="approved-buttons">
              {isComing && act(stopWords(m, now), on.stop)}
              {check}
            </div>
          )}
          {opened}
        </>
      );
    }
  }
}

function DraftWords({ purpose }: { purpose: ApprovedMessage['purpose'] }): JSX.Element {
  switch (purpose) {
    case 'ASKED_US':
      return <>For people who asked you to write to them here. The message says so.</>;
    case 'FIRST_MESSAGE':
      return (
        <>
          For people who did not ask. <b>We send it as advertising, so it costs more.</b> WhatsApp would count it as that anyway.
        </>
      );
    case 'ASK_NUMBER':
      return <>For customers who hide their phone number and last wrote more than 24 hours ago.</>;
    default:
      return <b>WhatsApp did not get this message.</b>;
  }
}

/** "18:20", or "2:10 tomorrow" for a pause over midnight. */
function pauseEnd(until: string, now: number): string {
  const day = comingDay(until, now);
  return day === 'tomorrow' ? `${clockTime(until)} tomorrow` : clockTime(until);
}
