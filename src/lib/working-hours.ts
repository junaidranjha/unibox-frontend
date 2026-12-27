import type { DaysOff, NumberHours, OpenDay } from '@/types/api';
import { DAYS, shortDay, WEEK } from './alerts';

/** The server has the same rules (unibox-backend/src/number-hours/working-hours.ts). It decides, this only shows. */
type Hours = Pick<NumberHours, 'isOn' | 'timeZone' | 'week' | 'daysOff'>;

/** People put this in the away message. The server writes the time instead. */
export const OPENING_TIME = '[opening time]';
/** Days. Longer than any holiday. */
const FAR = 400;

export const newHours = (workspace: string): NumberHours => ({
  isOn: false,
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  week: DAYS.map((_, day) => ({ day, open: day >= 1 && day <= 5, from: '09:00', to: '18:00', from2: null, to2: null })),
  daysOff: [],
  welcome: { isOn: false, text: `Hello, thank you for writing to ${workspace}. We will answer you here soon.` },
  away: { isOn: false, text: `Hello, we are closed right now. We open again ${OPENING_TIME} and will answer you then.` },
  version: 0,
});

export const dayOf = ({ week }: Pick<Hours, 'week'>, day: number): OpenDay => week.find((d) => d.day === day)!;

const daySame = (d: OpenDay): string => [d.day, d.open, d.from, d.to, d.from2, d.to2].join();
/** Whether somebody changed anything. The server can return the same in another order. */
export function isSame(a: NumberHours, b: NumberHours): boolean {
  const key = (h: NumberHours): string =>
    JSON.stringify([
      h.isOn, h.timeZone, WEEK.map((day) => daySame(dayOf(h, day))), h.daysOff.map((d) => [d.name, d.from, d.to]),
      h.welcome.isOn, h.welcome.text, h.away.isOn, h.away.text,
    ]);
  return key(a) === key(b);
}

/** What the two versions say differently, in words for the middle of a sentence. */
export function changesBetween(a: NumberHours, b: NumberHours): string[] {
  const key = ({ name, from, to }: DaysOff): string => `${name} ${from} ${to}`;
  const parts: [string, (h: NumberHours) => unknown][] = [
    ['the working hours', (h) => [h.isOn, WEEK.map((day) => daySame(dayOf(h, day)))]],
    ['the time zone', (h) => h.timeZone],
    ['the days off', (h) => h.daysOff.map(key).sort()],
    ['the welcome message', (h) => [h.welcome.isOn, h.welcome.text]],
    ['the away message', (h) => [h.away.isOn, h.away.text]],
  ];
  return parts.filter(([, of]) => JSON.stringify(of(a)) !== JSON.stringify(of(b))).map(([name]) => name);
}

/** Why these days cannot be added. */
export function wrongDaysOff({ from, to }: Pick<DaysOff, 'from' | 'to'>, list: DaysOff[], today: string): string | null {
  if (!from) return 'Choose the first day.';
  if (to < from) return 'The last day is before the first.';
  if (to < today) return from === to ? 'This day is over.' : 'These days are over.';
  return list.some((d) => d.from === from && d.to === to) ? 'This is in the list already.' : null;
}

/* ---------- times: "2026-12-24T18:00" on the number's own clock, a form that sorts ---------- */

const clocks = new Map<string, Intl.DateTimeFormat>();
export function localTime(timeZone: string, at: number): string {
  let clock = clocks.get(timeZone);
  if (!clock) {
    clock = new Intl.DateTimeFormat('en-GB', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    clocks.set(timeZone, clock);
  }
  const parts = Object.fromEntries(clock.formatToParts(at).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

const asDate = (local: string): Date => new Date(`${local.slice(0, 10)}T${local.slice(11) || '00:00'}Z`);
const addMinutes = (local: string, minutes: number): string =>
  new Date(asDate(local).getTime() + minutes * 60_000).toISOString().slice(0, 16);
/** Takes a day or a moment, and returns a day. */
const addDays = (local: string, days: number): string => addMinutes(local.slice(0, 10), days * 1440).slice(0, 10);
const daysBetween = (a: string, b: string): number =>
  (asDate(b.slice(0, 10)).getTime() - asDate(a.slice(0, 10)).getTime()) / 86_400_000;
export const weekday = (local: string): string => DAYS[asDate(local).getUTCDay()];

/** Opening times that begin on this day. One that ends after midnight belongs to the day it began. */
function openings(hours: Hours, date: string): [from: string, to: string][] {
  const day = dayOf(hours, asDate(date).getUTCDay());
  if (!day.open || hours.daysOff.some((d) => d.from <= date && date <= d.to)) return [];
  return [[day.from, day.to], [day.from2, day.to2]].flatMap(([from, to]): [string, string][] =>
    from && to ? [[`${date}T${from}`, `${to <= from ? addDays(date, 1) : date}T${to}`]] : [],
  );
}

/** When it closes. Null: it is not open. The same day without end: 'never'. */
export function closing(hours: Hours, now: string): string | 'never' | null {
  let end: string | null = null;
  for (let n = -1; n <= FAR; n++) {
    const date = addDays(now, n);
    if (end && date > end.slice(0, 10)) return end;
    for (const [from, to] of openings(hours, date)) {
      if (from <= (end ?? now) && (end ?? now) < to) end = to;
    }
    if (!end && n === 0) return null;
  }
  return 'never';
}

export const isOpenAt = (hours: Hours, at: number): boolean => closing(hours, localTime(hours.timeZone, at)) !== null;

export function nextOpening(hours: Hours, now: string): string | null {
  for (let n = 0; n <= FAR; n++) {
    const next = openings(hours, addDays(now, n)).find(([from]) => from > now);
    if (next) return next[0];
  }
  return null;
}

/** What a customer who writes for the first time gets at that moment: never both. */
export const firstAnswer = (hours: NumberHours, now: string): 'AWAY' | 'WELCOME' | null =>
  hours.isOn && hours.away.isOn && closing(hours, now) === null ? 'AWAY' : hours.welcome.isOn ? 'WELCOME' : null;

/** A moment when customers get the away message: now, or up to two hours after closing. */
export function closedMoment(hours: Hours, now: string): string | null {
  const end = closing(hours, now);
  if (end === null) return now;
  if (end === 'never') return null;
  const later = addMinutes(end, 120);
  return closing(hours, later) === null ? later : end;
}

const show = (local: string, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(asDate(local));

/** As customers read it: "tomorrow at 09:00". */
export function openingText(hours: Hours, now: string): string {
  const next = nextOpening(hours, now);
  if (!next) return 'soon';
  const days = daysBetween(now, next);
  const day =
    days === 0 ? 'today' : days === 1 ? 'tomorrow' : `on ${show(next, days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}`;
  return `${day} at ${next.slice(11)}`;
}

/** Short, for a row: "18:00", "Fri 09:00", "4 Jan 09:00". */
function short(local: string, now: string): string {
  const days = daysBetween(now, local);
  const day = days === 0 ? '' : days < 7 ? `${weekday(local).slice(0, 3)} ` : `${show(local, { day: 'numeric', month: 'short' })} `;
  return day + local.slice(11);
}

/** "open until 18:00", "closed until Mon 09:00". Says where that is, when the clocks there differ from here. */
export function openText(hours: Hours | null, at: number): string {
  if (!hours?.isOn) return 'always open';
  const now = localTime(hours.timeZone, at);
  const end = closing(hours, now);
  if (end === 'never') return 'always open';
  const next = end ? null : nextOpening(hours, now);
  if (!end && !next) return 'closed';
  const here = localTime(Intl.DateTimeFormat().resolvedOptions().timeZone, at);
  return `${end ? 'open' : 'closed'} until ${short((end ?? next)!, now)}${here === now ? '' : ` in ${cityOf(hours.timeZone)}`}`;
}

/* ---------- the week in words ---------- */

export const dayText = (d: OpenDay): string =>
  !d.open ? 'Closed' : `${timesText(d.from, d.to)}${d.from2 && d.to2 ? `, ${timesText(d.from2, d.to2)}` : ''}`;
const timesText = (from: string, to: string): string => (isWholeDay(from, to) ? 'All day' : `${from} to ${to}`);

/** "Mon to Fri, 09:00 to 18:00". */
export function hoursText(hours: Hours): string {
  const open = WEEK.map((day) => dayOf(hours, day)).filter((d) => d.open);
  if (open.length === 0) return 'Closed every day';
  if (new Set(open.map(dayText)).size > 1) return 'Different hours on some days';
  const isRun = open.length > 2 && WEEK.indexOf(open.at(-1)!.day) - WEEK.indexOf(open[0].day) === open.length - 1;
  const names = open.map((d) => shortDay(d.day));
  const days = open.length === 7 ? 'Every day' : isRun ? `${names[0]} to ${names.at(-1)}` : names.join(', ');
  return `${days}, ${dayText(open[0]).toLowerCase()}`;
}

/** Days that follow each other and are alike, together. */
export function weekGroups(hours: Hours): { days: string; text: string }[] {
  const groups: { from: number; to: number; text: string }[] = [];
  for (const day of WEEK) {
    const text = dayText(dayOf(hours, day));
    const last = groups.at(-1);
    if (last?.text === text) last.to = day;
    else groups.push({ from: day, to: day, text });
  }
  return groups.map(({ from, to, text }) => ({ days: from === to ? DAYS[from] : `${DAYS[from]} to ${DAYS[to]}`, text }));
}

/** "Friday, 25 December 2026", or "25 December 2026 to 2 January 2027". */
export function daysOffText({ from, to }: DaysOff): string {
  const date = (day: string): string => show(day, { day: 'numeric', month: 'long', year: 'numeric' });
  return from === to ? `${weekday(from)}, ${date(from)}` : `${date(from)} to ${date(to)}`;
}

/* ---------- changing it ---------- */

/** From midnight to midnight is the whole day. */
export const isWholeDay = (from: string, to: string): boolean => from === '00:00' && to === '00:00';

export function wrongDay({ from, to, from2, to2 }: OpenDay): string | null {
  const isEmpty = (a: string, b: string): boolean => a === b && !isWholeDay(a, b);
  if (from2 === null || to2 === null) return isEmpty(from, to) ? 'Opens and closes at the same time.' : null;
  if (isEmpty(from2, to2)) return 'Opens and closes at the same time.';
  return from < to && to < from2 ? null : 'The break must end after it begins.';
}

const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const timeOf = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** An hour in the middle of the day. Null: too short for one, or its middle is at midnight. */
export function withBreak(day: OpenDay): OpenDay | null {
  const start = minutesOf(day.from);
  const end = minutesOf(day.to) + (day.to <= day.from ? 1440 : 0);
  const pause = Math.floor((start + end) / 2 / 30) * 30 - 30;
  if (pause <= start || pause + 60 >= 1440 || pause + 60 >= end) return null;
  return { ...day, to: timeOf(pause), from2: timeOf(pause + 60), to2: day.to };
}
export const withoutBreak = (day: OpenDay): OpenDay => ({ ...day, to: day.to2 ?? day.to, from2: null, to2: null });

export type Problems = Partial<Record<`day-${number}` | 'welcome' | 'away', string>>;
/** What the server would refuse. Texts count only where we send them. */
export function problemsOf(hours: NumberHours, sends: boolean): Problems {
  const problems: Problems = {};
  if (hours.isOn) {
    for (const day of WEEK.map((d) => dayOf(hours, d))) {
      const problem = day.open && wrongDay(day);
      if (problem) problems[`day-${day.day}`] = problem;
    }
  }
  if (!sends) return problems;
  const noText = 'Write a message, or turn it off.';
  if (hours.welcome.isOn && !hours.welcome.text.trim()) problems.welcome = noText;
  if (hours.isOn && hours.away.isOn && !hours.away.text.trim()) problems.away = noText;
  return problems;
}

/* ---------- time zones ---------- */

/** "America/Argentina/Buenos_Aires" is "Buenos Aires". */
export const cityOf = (zone: string): string => (zone.split('/').at(-1) ?? zone).replace(/_/g, ' ');

/** All of them by region, with the one that is chosen: it can have an older name. */
export function zonesByRegion(chosen: string): [region: string, zones: string[]][] {
  const all = new Set([...(Intl.supportedValuesOf?.('timeZone') ?? []), chosen]);
  const regions = new Map<string, string[]>();
  for (const zone of all) {
    const region = zone.includes('/') ? zone.slice(0, zone.indexOf('/')) : 'Other';
    regions.set(region, [...(regions.get(region) ?? []), zone]);
  }
  return [...regions]
    .map(([region, zones]): [string, string[]] => [region, zones.sort((a, b) => cityOf(a).localeCompare(cityOf(b)))])
    .sort(([a], [b]) => a.localeCompare(b));
}
