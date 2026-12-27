import { contactName, listOf, plural } from '@/lib/format';
import { plainWords } from '@/lib/formatting';
import type { PopupWords } from '@/lib/live-alerts';
import { numberName } from '@/lib/number-name';
import type { LiveAlert, NumberAlert, QuietDay, WhatsAppNumber } from '@/types/api';
import { APP_NAME } from './brand';

/** As in Date, Sunday is 0. People see Monday first. */
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
export const dayAfter = (day: number): number => (day + 1) % 7;
export const shortDay = (day: number): string => DAYS[day].slice(0, 3);

/** For a number nobody chose anything for. The server means the same. */
export const newAlert = (whatsappNumberId: string): NumberAlert => ({
  whatsappNumberId,
  sound: true,
  popup: true,
  email: true,
  quiet: 'NEVER',
  quietDays: [],
});

/** In the order of the week. */
export const inOrder = (days: QuietDay[]): QuietDay[] => [...days].sort((a, b) => WEEK.indexOf(a.day) - WEEK.indexOf(b.day));

/** Only what counts for this day: the other times stay as they were chosen before. */
const timesOf = ({ all, until, from, to }: QuietDay): string => (all ? until : `${from} to ${to}`);
export const areAlike = (days: QuietDay[]): boolean => new Set(days.map((d) => `${d.all} ${timesOf(d)}`)).size < 2;

/** A day that is chosen starts like the last one of the week that was chosen before. */
export function withDay(days: QuietDay[], day: number): QuietDay[] {
  const last = inOrder(days).at(-1) ?? { all: true, until: '08:00', from: '20:00', to: '08:00' };
  return inOrder([...days.filter((d) => d.day !== day), { ...last, day }]);
}

const EVERY_DAY = 'every day';
/** "Mon to Fri", or "Mon, Wed, Sun". */
function daysText(days: QuietDay[]): string {
  if (days.length === 7) return EVERY_DAY;
  const names = days.map((d) => shortDay(d.day));
  const isRun = days.length > 2 && WEEK.indexOf(days.at(-1)!.day) - WEEK.indexOf(days[0].day) === days.length - 1;
  return isRun ? `${names[0]} to ${names.at(-1)}` : names.join(', ');
}

/** Quiet nights must not read like quiet days. */
function quietText({ quiet, quietDays }: NumberAlert, hasHours: boolean): string | null {
  if (quiet === 'CLOSED') return hasHours ? 'Quiet when closed' : null;
  const days = inOrder(quietDays);
  if (quiet !== 'DAYS' || days.length === 0) return null;
  const [first] = days;
  if (days.every((d) => d.all)) {
    return days.length === 1
      ? `Quiet ${DAYS[first.day]}, until ${shortDay(dayAfter(first.day))} ${first.until}`
      : `Quiet all day, ${daysText(days)}`;
  }
  if (!areAlike(days)) {
    const whole = days.filter((d) => d.all);
    const atTimes = daysText(days.filter((d) => !d.all));
    return `Quiet at times ${atTimes === EVERY_DAY ? '' : 'on '}${atTimes}${whole.length > 0 ? `, all day ${daysText(whole)}` : ''}`;
  }
  if (days.length === 7) return `Quiet ${timesOf(first)}`;
  return `Quiet ${days.length === 1 ? DAYS[first.day] : daysText(days)}, ${timesOf(first)}`;
}

/** What reaches somebody for one number, in a line. A pop-up or email that cannot come is left out. */
export function alertText(alert: NumberAlert, { isActive, hours }: WhatsAppNumber, can: { popup: boolean; email: boolean }): string {
  if (!isActive) return 'Turned off, no alerts';
  const kinds = [alert.sound && 'sound', alert.popup && can.popup && 'pop-up', alert.email && can.email && 'email'].filter(Boolean);
  if (kinds.length === 0) return 'Off';
  const text = kinds.join(', ');
  return [text[0].toUpperCase() + text.slice(1), quietText(alert, !!hours?.isOn)].filter(Boolean).join('. ');
}

export const waitText = (minutes: number): string => (minutes === 60 ? '1 hour' : plural(minutes, 'minute'));

const NAMES_SHOWN = 3;

/** One pop-up for these. A browser gives it a title and a text only, so the number stands in the title. */
export function popupWords(alerts: LiveAlert[], numbers: WhatsAppNumber[]): PopupWords {
  const ids = new Set(alerts.flatMap((a) => a.whatsappNumberIds));
  const about = listOf(numbers.filter((n) => ids.has(n.id)).map((n) => numberName(n, numbers)), 'and');
  const title = (what: string): string => (about ? `${what} · ${about}` : what);
  if (alerts.length > 1) {
    const names = alerts.flatMap((a) => (a.contact ? contactName(a.contact) : []));
    const more = names.length - NAMES_SHOWN;
    const shown = more > 0 ? [...names.slice(0, NAMES_SHOWN), `${more} more`] : names;
    return {
      title: title(`${alerts.length} new chats`),
      text: names.length === alerts.length ? listOf(shown, 'and') : `Open ${APP_NAME} to read them.`,
    };
  }
  const [{ kind, contact, byName, text, customers }] = alerts;
  if (kind === 'QUIET_OVER') {
    return { title: title('Quiet hours are over'), text: `${plural(customers ?? 0, 'customer')} wrote and ${customers === 1 ? 'waits' : 'wait'} for an answer.` };
  }
  if (kind === 'REMINDER') {
    return contact
      ? { title: title(`Reminder: ${contactName(contact)}`), text: 'You asked to come back to this chat.' }
      : { title: title('Reminder'), text: `Open ${APP_NAME} to read it.` };
  }
  const from = kind === 'MENTION' ? byName && `${byName} mentioned you` : contact && contactName(contact);
  return from
    ? { title: title(from), text: plainWords(text ?? '') }
    : { title: title(kind === 'MENTION' ? 'New note for you' : 'New message'), text: `Open ${APP_NAME} to read it.` };
}

/** What the example pop-up says. */
export const examplePopup = (withText: boolean, name: string): PopupWords =>
  withText
    ? { title: `Amara Osei · ${name}`, text: 'Can we move the tasting to Friday?' }
    : { title: `New message · ${name}`, text: `Open ${APP_NAME} to read it.` };
