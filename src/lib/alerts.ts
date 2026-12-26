import { plural } from '@/lib/format';
import type { NumberAlert, QuietDay } from '@/types/api';

/** As in Date, Sunday is 0. People see Monday first. */
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
export const dayAfter = (day: number): number => (day + 1) % 7;
export const shortDay = (day: number): string => DAYS[day].slice(0, 3);

/** For a number nobody chose anything for. The server means the same. */
export const newAlert = (whatsappNumberId: string): NumberAlert => ({ whatsappNumberId, email: true, quiet: 'NEVER', quietDays: [] });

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
function quietText({ quiet, quietDays }: NumberAlert): string | null {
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

/** What somebody chose for one number, in a line. */
export const alertText = (alert: NumberAlert, isTurnedOn: boolean): string => {
  if (!isTurnedOn) return 'Turned off, no alerts';
  return alert.email ? ['Email', quietText(alert)].filter(Boolean).join('. ') : 'Off';
};

export const waitText = (minutes: number): string => (minutes === 60 ? '1 hour' : plural(minutes, 'minute'));
