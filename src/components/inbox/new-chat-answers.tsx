'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { MakerStart } from '@/components/approved/approved-maker';
import { Button } from '@/components/ui/button';
import { APPROVED_PAGE, MEET } from '@/lib/approved';
import { clockTime } from '@/lib/format';
import { isUsable, OFF, type FromNumber } from '@/lib/hooks/use-new-chat';
import { capital, type Reader } from '@/lib/number-problems';
import type { ApprovedMessage, FirstChoice, WhatsAppNumber } from '@/types/api';
import type { FirstPurpose } from './first-questions';

/** What the new chat window answers: a chat that is there already, or why no message can go out. */

interface AnswerProps {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  isBad?: boolean;
  /** This came up when they pressed Send. The keyboard goes here, because Send is gone. */
  isRefused?: boolean;
}

export const Answer = ({ title, children, action, isBad, isRefused }: AnswerProps): JSX.Element => (
  <div
    className="answer"
    data-bad={isBad || isRefused || undefined}
    data-refused={isRefused || undefined}
    tabIndex={isRefused ? -1 : undefined}
    role={isBad || isRefused ? 'alert' : 'status'}
  >
    <div>
      {isRefused && <b>Nothing was sent.</b>}
      <b dir="auto">{title}</b>
      {children}
    </div>
    {action}
  </div>
);

export const linkTo = (n: WhatsAppNumber): string => `wa.me/${n.displayPhone.replace(/\D/g, '')}`;

/** Said on the button itself: a notice would cover the window. */
export function CopyLink({ number }: { number: WhatsAppNumber }): JSX.Element {
  const [said, setSaid] = useState<'Copied' | 'Not copied' | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), 2_000);
    return () => clearTimeout(timer);
  }, [said]);
  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(`https://${linkTo(number)}`);
      setSaid('Copied');
    } catch {
      setSaid('Not copied');
    }
  }
  return (
    <Button variant="outline" aria-live="polite" onClick={() => void copy()}>
      {said ?? 'Copy link'}
    </Button>
  );
}

/** All numbers of this person are listed, but none of them can be chosen. */
export function NoneToChoose({ from, reader }: { from: FromNumber[]; reader: Reader }): JSX.Element {
  const isOne = from.length === 1;
  const isEach = (off: string): boolean => from.every((f) => f.off === off);
  const reconnect = reader.isManager
    ? 'Connect it again to write to somebody new.'
    : `Ask ${reader.helpers} to reconnect ${isOne ? 'it' : 'one'}.`;
  const toNumbers = reader.isManager && (
    <Button asChild variant="outline">
      <Link href="/numbers">Open Numbers</Link>
    </Button>
  );
  if (isEach(OFF.gone)) {
    return (
      <Answer title={isOne ? `${reader.name} is not connected` : 'None of your numbers is connected'} action={toNumbers}>
        {isOne || !reader.isManager ? reconnect : 'Connect one again to write to somebody new.'}
      </Answer>
    );
  }
  const has = (off: string): boolean => from.some((f) => f.off === off);
  return (
    <Answer title={`You can’t write first from ${isOne ? reader.name : 'any of these numbers'}`} action={has(OFF.gone) && toNumbers}>
      {has(OFF.admins) && `WhatsApp can block a number that is linked with a QR code, so only owners and admins write first from it. `}
      {has(OFF.never) && `${isOne ? 'It' : isEach(OFF.never) ? 'They' : 'Some'} can only answer people who write to you. `}
      {has(OFF.gone) && (reader.isManager ? 'One that is not connected can be connected again.' : `Ask ${reader.helpers} to reconnect one.`)}
    </Answer>
  );
}

/** Our texts, for when the prepared message was deleted. The backend makes the first ones (approved-messages/text.ts), so change both. */
function prepared(purpose: FirstPurpose, company: string): Pick<MakerStart, 'name' | 'text' | 'examples'> {
  const hello = `Hello [First name], this is [Your name] from ${company.replace(/[[\]{}]/g, '').replace(/\s+/g, ' ').trim()}.`;
  const people = { 'First name': 'Anna', 'Your name': 'Olivia' };
  return purpose === 'ASKED_US'
    ? {
        name: 'They asked us to write',
        text: `${hello} You asked us to write to you here about [Topic]. Is now a good time?`,
        examples: { ...people, Topic: 'your booking' },
      }
    : {
        name: 'First message',
        text: `${hello} I am writing about [Topic]. May I ask you a question here?`,
        examples: { ...people, Topic: 'a booking for your team' },
      };
}

interface NotReadyProps {
  number: WhatsAppNumber;
  messages: FirstChoice[];
  reader: Reader;
  company: string;
  /** All of them with their text, for owners and admins. */
  all: ApprovedMessage[] | undefined;
  onMake: (start: MakerStart) => void;
}

const startWith = ({ name, text, language, examples, purpose }: ApprovedMessage, wabaId: string | null): MakerStart => ({
  wabaId,
  name,
  text,
  language,
  examples,
  purpose,
});

const DecideLink = (): JSX.Element => (
  <Button asChild variant="number">
    <Link href={APPROVED_PAGE}>Decide…</Link>
  </Button>
);

/** What helps most comes first. */
const NEAREST: ApprovedMessage['state'][] = ['decide', 'waiting', 'sending', 'draft', 'refused', 'paused', 'off', 'archived', 'gone'];

/** The answer to our question is clear, but this number cannot send that message now. */
export function NotYet({
  number,
  messages,
  reader,
  company,
  all,
  onMake,
  purpose,
  others,
}: NotReadyProps & { purpose: FirstPurpose; /** Numbers that can. */ others: string }): JSX.Element {
  const { isManager, helpers } = reader;
  const message = messages
    .filter((m) => m.purpose === purpose)
    .sort((a, b) => NEAREST.indexOf(a.state) - NEAREST.indexOf(b.state))[0];
  const full = all?.find((m) => m.id === message?.id);
  const name = message?.name ?? prepared(purpose, company).name;
  const ask = (what: string): string => (isManager ? '' : ` Ask ${helpers} to ${what}.`);
  const notYet = `“${name}” is not approved for ${reader.name} yet`;
  const notNow = `“${name}” can’t be sent from ${reader.name} now`;
  const edit = (label: string): React.ReactNode =>
    full && (
      <Button variant="number" onClick={() => onMake({ ...startWith(full, number.wabaId), editing: full })}>
        {label}
      </Button>
    );
  const again = full && (
    <Button variant="number" onClick={() => onMake(startWith(full, number.wabaId))}>
      Make a new one…
    </Button>
  );
  const say = (title: string, text: string, action?: React.ReactNode): JSX.Element => (
    <Answer title={title} action={isManager && action}>
      {text}
      {others && ` Or write from ${others}.`}
    </Answer>
  );
  switch (message?.state) {
    case undefined:
      return say(
        `${reader.name} has no “${name}”`,
        `WhatsApp has to approve one first. The answer can take up to 24 hours.${ask('make one')}`,
        <Button
          variant="number"
          onClick={() => onMake({ ...prepared(purpose, company), wabaId: number.wabaId, language: 'en', purpose })}
        >
          Make one…
        </Button>,
      );
    case 'draft':
      return say(
        notYet,
        isManager
          ? 'It is prepared: read it and send it to WhatsApp. The answer can take up to 24 hours.'
          : `Ask ${helpers} to send it to WhatsApp.`,
        edit('Send it to WhatsApp…'),
      );
    case 'waiting':
    case 'sending':
      return say(notYet, 'WhatsApp is reading it. That can take up to 24 hours.');
    case 'decide':
      return say(
        `“${name}” counts as advertising`,
        `WhatsApp approved it, but it costs more. ${isManager ? 'Decide if your team may use it.' : `${capital(helpers)} decides if you may use it.`}`,
        <DecideLink />,
      );
    case 'paused':
      return say(notNow, message.pausedUntil ? `WhatsApp paused it until ${clockTime(message.pausedUntil)}.` : 'WhatsApp paused it for a few hours.');
    case 'refused':
      return say(notNow, `WhatsApp refused it.${ask('fix it')}`, edit('Fix it…'));
    case 'archived':
      return say(notNow, `WhatsApp put it away.${ask('make a new one')}`, again);
    case 'gone':
      return say(notNow, `WhatsApp no longer has it.${ask('make a new one')}`, again);
    default:
      return say(notNow, `WhatsApp switched it off.${ask('make a new one')}`, again);
  }
}

/** This number has nothing at all to write first with, and none of the messages we prepared. */
export function NoneFor({ number, messages, reader, onMake }: Omit<NotReadyProps, 'all' | 'company'>): JSX.Element {
  const { isManager, helpers } = reader;
  const find = (...states: ApprovedMessage['state'][]): FirstChoice | undefined => messages.find((m) => states.includes(m.state));
  const toDecide = find('decide');
  if (toDecide) {
    return (
      <Answer title={`“${toDecide.name}” counts as advertising`} action={isManager && <DecideLink />}>
        WhatsApp approved it, but it costs more.{' '}
        {isManager ? 'Decide if your team may use it.' : `${capital(helpers)} decides if you may use it.`}
      </Answer>
    );
  }
  const waiting = find('waiting', 'sending');
  if (waiting) {
    return (
      <Answer title={`WhatsApp is reading “${waiting.name}”`}>
        That can take up to 24 hours. You can write to new people from this number when it is approved.
      </Answer>
    );
  }
  return (
    <Answer
      title={`${reader.name} has no approved messages${messages.some(isUsable) ? ' for this' : ' ready'}`}
      action={
        isManager && (
          <Button
            variant="number"
            onClick={() => onMake({ wabaId: number.wabaId, name: '', text: '', language: 'en', examples: {}, purpose: null })}
          >
            Make one…
          </Button>
        )
      }
    >
      {MEET} You also need one to write first.{!isManager && ` Ask ${helpers} to make one.`}
    </Answer>
  );
}
