import { addDays, addHours, differenceInCalendarDays, format, getDay, getHours, set } from 'date-fns';
import type { Conversation, NumberAlert, NumberHours, WhatsAppNumber } from '@/types/api';
import { clockTime, contactName, firstName } from './format';
import type { Reader } from './number-problems';
import { laterWords } from './reply-time';
import { isOpenAt } from './working-hours';

/** "Remind me": a chat put aside until a time. The server decides which lists leave it out, this only shows it sooner. */

const customerOf = (c: Conversation): string => firstName(contactName(c.contact));

/** One that is still to come. */
export const toCome = (c: Conversation | undefined): Conversation['reminder'] => (c?.reminder && !c.reminder.returnedAt ? c.reminder : null);

/** Its time came, and this person asked for it and has not opened the chat since. */
export const isBack = (c: Conversation | undefined, viewerId: string | undefined): boolean =>
  !!c?.reminder?.returnedAt && c.reminder.userId === viewerId;

const isUnsent = (c: Conversation): boolean => c.lastMessage?.direction === 'OUTBOUND' && c.lastMessage.status === 'FAILED';

/** With a reminder it stays in the lists: somebody has to see it now. */
export const staysListed = (c: Conversation): boolean => !!c.waitingSince || isUnsent(c);

/** Stands only under "Reminders". Never a chat that needs somebody now, or with a note this person has to see. */
export const isPutAside = (c: Conversation, mentions: string[] = []): boolean =>
  !!toCome(c) && !staysListed(c) && !mentions.includes(c.id) && new Date(c.reminder!.at).getTime() > Date.now();

/** Only whoever has the chat, or takes a free one. */
export const canRemind = (c: Conversation, viewerId: string | undefined): boolean =>
  c.status !== 'RESOLVED' && (!c.assignment || c.assignment.userId === viewerId);

/* ---------- times ---------- */

const at = (day: Date, hours: number): Date => set(day, { hours, minutes: 0, seconds: 0, milliseconds: 0 });

export function reminderTimes(now: number): { label: string; at: Date }[] {
  const nextMonday = (8 - getDay(now)) % 7 || 7;
  return [
    { label: 'In 1 hour', at: addHours(now, 1) },
    // Whoever is still up means the morning after sleeping, which is not tomorrow's.
    ...(getHours(now) < 5 ? [{ label: 'This morning', at: at(new Date(now), 9) }] : []),
    getHours(now) < 14 ? { label: 'This afternoon', at: at(new Date(now), 15) } : { label: 'In 3 hours', at: addHours(now, 3) },
    { label: 'Tomorrow morning', at: at(addDays(now, 1), 9) },
    // On a Sunday that is tomorrow, and on a Monday it is in a week.
    ...(nextMonday === 1 || nextMonday === 7 ? [] : [{ label: 'Monday morning', at: at(addDays(now, nextMonday), 9) }]),
    { label: 'In a week', at: at(addDays(now, 7), 9) },
  ];
}

/** In a sentence, never more than a year away: "today at 18:00", "tomorrow at 09:00", "yesterday at 16:42", "on Monday at 09:00", "on 4 January at 09:00". */
export function whenText(iso: string, now: number): string {
  const date = new Date(iso);
  const days = differenceInCalendarDays(date, now);
  const near: Record<number, string> = { [-1]: 'yesterday', 0: 'today', 1: 'tomorrow' };
  const day = near[days] ?? `on ${format(date, days > 0 && days < 7 ? 'EEEE' : 'd MMMM')}`;
  return `${day} at ${clockTime(iso)}`;
}

/** For a row or a menu: "17:42", "Fri 09:00", "4 Jan 09:00". */
export function whenShort(iso: string, now: number): string {
  const date = new Date(iso);
  const days = differenceInCalendarDays(date, now);
  if (days === 0) return clockTime(iso);
  return format(date, days > 0 && days < 7 ? 'EEE HH:mm' : 'd MMM HH:mm');
}

/* ---------- words ---------- */

/** What happens to the chat meanwhile. */
export function meanwhile(c: Conversation, isAlone: boolean): string {
  const name = customerOf(c);
  const takes = !c.assignment && !isAlone ? 'This chat becomes yours. ' : '';
  if (c.waitingSince) {
    return `${takes}${name} waits for an answer, so the chat stays in ${isAlone ? 'your' : 'everybody’s'} lists and only shows the time.`;
  }
  if (isUnsent(c)) return `${takes}The last message was not sent, so the chat stays in ${isAlone ? 'your' : 'everybody’s'} lists and only shows the time.`;
  return `${takes}Until then the chat is only under “Reminders”${isAlone ? '' : ', for the whole team'}. It comes back at once if ${name} writes.`;
}

/** When WhatsApp stops letting us answer, and what works then. Null: it never stops. `until` is null when it has. */
export function replyLimit(c: Conversation, number: WhatsAppNumber | undefined, reader: Reader | undefined, hasApproved: boolean): { until: string | null; text: string } | null {
  if (!number || !reader || (c.canReply && !c.canReplyUntil)) return null;
  const name = customerOf(c);
  const later = laterWords(name, number, reader, hasApproved);
  if (c.canReply && new Date(c.canReplyUntil!).getTime() > reader.now) return { until: c.canReplyUntil!, text: later };
  const now = later.replace(/^Later (.)/, (_, letter: string) => letter.toUpperCase());
  if (c.replyBlock === 'NOT_YET' && hasApproved) return { until: null, text: `${name} has not written to you yet. ${now}` };
  if (c.replyBlock === 'NOT_YET') return { until: null, text: `${name} has not written since the number was connected. You can answer here when they do.` };
  const why = c.replyBlock === 'NOT_SINCE' ? `${name} has not written since the number was connected again.` : 'WhatsApp’s 24 hours to reply are over.';
  return { until: null, text: `${why} ${now}` };
}

/* ---------- quiet hours: then the chat comes back, but we say so only when they end ---------- */

const STEP_MS = 15 * 60_000;
const FAR_DAYS = 30;

function isQuiet({ quiet, quietDays }: NumberAlert, hours: NumberHours | null | undefined, moment: number): boolean {
  if (quiet === 'CLOSED') return !!hours?.isOn && !isOpenAt(hours, moment);
  if (quiet !== 'DAYS') return false;
  const time = format(moment, 'HH:mm');
  const day = getDay(moment);
  const today = quietDays.find((d) => d.day === day);
  const before = quietDays.find((d) => d.day === (day + 6) % 7);
  return (
    (!!today && (today.all || (time >= today.from && (time < today.to || today.to < today.from)))) ||
    (!!before && time < (before.all ? before.until : before.to < before.from ? before.to : ''))
  );
}

/** Null: not quiet then. Undefined: quiet for longer than anybody plans. */
export function quietEnd(alert: NumberAlert, hours: NumberHours | null | undefined, moment: number): string | null | undefined {
  if (!isQuiet(alert, hours, moment)) return null;
  const start = Math.ceil((moment + 1) / STEP_MS) * STEP_MS;
  for (let t = start; t < start + FAR_DAYS * 86_400_000; t += STEP_MS) {
    if (!isQuiet(alert, hours, t)) return new Date(t).toISOString();
  }
  return undefined;
}
