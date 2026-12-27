import type { ChatGap, NumberGap, NumberOutage, OutageCause, TestNotice, WhatsAppNumber } from '@/types/api';
import { clockTime, dayOrTime, firstName, listOf, momentOf, plural, spanOf } from './format';
import { phoneWith, UNLINKED } from './phone-app';

/** Words for numbers that stopped working. Texts for agents name who can help, never a phone they may not have. */

/** What a text depends on besides the number. */
export interface Reader {
  /** The number's name, clear next to others of the same name. */
  name: string;
  isManager: boolean;
  userId: string | undefined;
  /** "Nora or Priya", or "an admin": who can do something about it. Not this person. */
  helpers: string;
  /** Each of them, with a name that is clear among them. */
  managers: { userId: string; name: string }[];
  /** No number can be linked with a QR code now. */
  isQrOff: boolean;
  now: number;
}

const WHY: Record<OutageCause, string> = {
  ...UNLINKED,
  ACCESS: 'Meta no longer accepts our access.',
  QR: 'The link to WhatsApp on the phone ended.',
  BLOCKED: 'WhatsApp does not let this number send.',
  TEST: 'A test message did not arrive.',
  UNPROVEN: 'No message has arrived yet.',
};

/** What stopped working by itself, as long as it does not work. */
export function outageOf({ isActive, isConnected, phoneApp, outage }: WhatsAppNumber): NumberOutage | null {
  if (!isActive || !outage) return null;
  const { cause } = outage;
  const canBeConnected = cause === 'BLOCKED' || isDoubted(outage) || (cause === 'ACCESS' && !!phoneApp);
  // It was connected again a moment ago, and the list does not know yet that this is over.
  return isConnected && !canBeConnected ? null : outage;
}
/** Connected as far as anybody can see, but a test message did not arrive. */
export const isDoubted = (outage: NumberOutage | null): boolean =>
  outage?.cause === 'TEST' || outage?.cause === 'UNPROVEN';
export const isWorking = (n: WhatsAppNumber): boolean => !n.isActive || (n.isConnected && !outageOf(n));
/** Before the numbers have loaded, nothing is known to be in the way. */
export function canSend(n: WhatsAppNumber | undefined): boolean {
  if (!n) return true;
  const outage = outageOf(n);
  return n.isActive && n.isConnected && (!outage || isDoubted(outage));
}
/** QR links often come back by themselves within moments. The sidebar shows it at once all the same. */
const SETTLES_MS = 2 * 60_000;
export const isShort = ({ cause, since }: NumberOutage, now: number): boolean =>
  cause === 'QR' && now - new Date(since).getTime() < SETTLES_MS;

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
export const hasPhone = (n: WhatsAppNumber): boolean => !!n.phoneApp || n.provider === 'UNOFFICIAL';
export const thePhone = (n: WhatsAppNumber): string => ['the phone', phoneWith(n)].filter(Boolean).join(' ');

/** Added with typed-in Meta details, rather than through Meta's own window. */
export const isTypedIn = (n: WhatsAppNumber): boolean => n.provider === 'META' && !n.phoneApp;
/** Whether an owner or admin can do something here to get it connected again. */
export const canReconnect = (n: WhatsAppNumber): boolean => !isWorking(n) && (hasPhone(n) || isTypedIn(n));
export const isBlocked = (n: WhatsAppNumber): boolean => outageOf(n)?.cause === 'BLOCKED';

/** Connecting it again would not help, so say what does. */
export const needsSteps = (n: WhatsAppNumber): boolean =>
  ['PERSONAL_APP', 'NUMBER_CHANGED', 'BLOCKED'].includes(outageOf(n)?.cause ?? '');
export const fixLabel = (n: WhatsAppNumber): string =>
  needsSteps(n) ? 'See what to do' : outageOf(n)?.cause === 'ACCESS' ? 'Renew access' : 'Reconnect';
export function stateLabel(n: WhatsAppNumber): string {
  const outage = outageOf(n);
  if (isDoubted(outage)) return 'Not receiving';
  return { ACCESS: 'Can’t send', BLOCKED: 'Blocked' }[outage?.cause as string] ?? 'Not connected';
}

export function whyLost(n: WhatsAppNumber, outage: NumberOutage, r: Reader): string {
  const { cause, until } = outage;
  if (isDoubted(outage)) return testFailed(n, outage, r);
  if (cause === 'BLOCKED' && until) return `WhatsApp does not let this number send until ${dayOrTime(until, r.now)}.`;
  return cause === 'META' && !hasPhone(n) ? 'Meta no longer sends its messages here.' : WHY[cause];
}

export function lostTitle(n: WhatsAppNumber, { cause, since }: NumberOutage, { name, now }: Reader): string {
  const [day, time] = momentOf(since, now).split(', ');
  const at = !time ? `at ${day}` : `${day === 'yesterday' ? '' : 'on '}${day} at ${time}`;
  if (cause === 'PERSONAL_APP') return `${name} moved to the personal WhatsApp app`;
  if (cause === 'NUMBER_CHANGED') return `The phone for ${name} now uses another number`;
  if (cause === 'ACCESS') return `You can’t answer from ${name} since ${momentOf(since, now)}`;
  if (cause === 'BLOCKED') return `WhatsApp has blocked sending from ${name}`;
  if (cause === 'TEST' || cause === 'UNPROVEN') return `${name} is not receiving`;
  return `${name} lost its connection ${at}`;
}

/** The few words that fit on one line of a phone. A long name is cut there, but never what happened. */
export type ShortText = [name: string, text: string];
export function lostShort(n: WhatsAppNumber, { name }: Reader): ShortText {
  const outage = outageOf(n);
  if (isDoubted(outage)) return [name, ' is not receiving'];
  return [name, { ACCESS: ' can’t send', BLOCKED: ' is blocked' }[outage?.cause as string] ?? ' is not connected'];
}

/** What it means for whoever reads it. */
export function lostMeaning(n: WhatsAppNumber, outage: NumberOutage, r: Reader): string {
  const { cause, until } = outage;
  const { isManager } = r;
  if (isDoubted(outage)) return `${testFailed(n, outage, r)} Customers’ messages may be missing here.`;
  if (cause === 'BLOCKED') {
    return `You can’t send${until ? ` until ${dayOrTime(until, r.now)}` : ' from it'}. New messages may still arrive here.`;
  }
  if (cause === 'ACCESS') return `${isManager ? `${WHY.ACCESS} ` : ''}New messages may still arrive here.`;
  if (!isManager || !hasPhone(n)) return 'New messages do not arrive here.';
  if (cause === 'NUMBER_CHANGED') return 'Customers who write to the old number may not reach you.';
  if (cause === 'PERSONAL_APP') return `New messages arrive there, on ${thePhone(n)}, and not here.`;
  return `New messages still reach ${thePhone(n)}, but not this inbox.`;
}

/** Which of the others got an email about it, or get one. */
function whoIsTold({ email }: NumberOutage, { managers }: Reader): { names: string[]; isAll: boolean } | null {
  const told = managers.filter((m) => email?.userIds.includes(m.userId));
  return told.length ? { names: told.map((m) => m.name), isAll: told.length === managers.length } : null;
}

/** "They got an email at 14:15." for somebody who has just read who can help. */
function emailLine(outage: NumberOutage, r: Reader): string {
  const told = whoIsTold(outage, r);
  if (!told) return '';
  const { at, isSent } = outage.email!;
  const [who, get] = told.isAll
    ? ['they', 'get']
    : told.names.length > 3
      ? [`${told.names.length} of them`, 'get']
      : [listOf(told.names, 'and'), told.names.length > 1 ? 'get' : 'gets'];
  if (isSent) return `${capital(who)} got an email at ${momentOf(at, r.now)}.`;
  if (isDoubted(outage) || r.now >= new Date(at).getTime()) return `${capital(who)} ${get} an email now.`;
  return `If it is not back by ${clockTime(at)}, ${who} ${get} an email.`;
}

/** "…marked red for everybody, and you and Priya get an email." */
export function alsoTold(outage: NumberOutage | null, r: Reader): string {
  if (!outage?.email) return '';
  const { userIds, isSent } = outage.email;
  const others = whoIsTold(outage, r)?.names ?? [];
  const isMe = !!r.userId && userIds.includes(r.userId);
  const names = [...(isMe ? ['you'] : []), ...(others.length > 3 ? [`${others.length} owners and admins`] : others)];
  if (names.length === 0) return '';
  return `, and ${listOf(names, 'and')} ${isSent ? 'got' : isMe || others.length > 1 ? 'get' : 'gets'} an email`;
}

/** It was linked with a QR code, and nobody can do that again now. */
export const isShutOut = (n: WhatsAppNumber, { isQrOff }: Reader): boolean =>
  isQrOff && n.provider === 'UNOFFICIAL' && !isWorking(n);
/** What people can still do then. */
export const shutOutWords = ({ isManager, helpers }: Reader): string =>
  `Linking with a QR code is switched off right now. ${
    isManager ? 'Answer its customers on the phone.' : `Ask ${helpers} who answers its customers on the phone.`
  }`;

/** For agents: who can act, and whether they know. For everybody: whether they were asked. */
export function whoActs(n: WhatsAppNumber, outage: NumberOutage, r: Reader): string {
  if (isShutOut(n, r)) return shutOutWords(r);
  const { cause, askedAt, askedById, askedByName } = outage;
  const can =
    { NUMBER_CHANGED: 'connect the new number', PERSONAL_APP: 'move it back', ACCESS: 'renew the access', BLOCKED: 'ask WhatsApp to check this again' }[
      cause as string
    ] ?? 'reconnect it';
  const asker = askedById === r.userId ? 'You' : askedByName && firstName(askedByName);
  const asked = askedAt && asker ? `${asker} asked ${r.isManager ? 'for help' : 'them'} at ${momentOf(askedAt, r.now)}.` : '';
  return [!r.isManager && `${capital(r.helpers)} can ${can}.`, !r.isManager && emailLine(outage, r), asked].filter(Boolean).join(' ');
}

// ---------- a test message ----------

const HOUR = 60 * 60_000;

/** What a test means to whoever reads it. LATE: nobody answered for an hour, so an owner or admin should know. */
export type TestState = 'waiting' | 'ask' | 'arrived' | 'late' | 'theirs';

export function testState(n: WhatsAppNumber, { userId, isManager, now }: Reader): TestState | null {
  const { test: t, quiet } = n;
  const outage = outageOf(n);
  if (!t || !n.isActive || !n.isConnected) return null;
  const isMine = !!t.byId && t.byId === userId;
  // Silent or out again since then: that result says nothing any more.
  if (t.arrivedAt) return isMine && !quiet && !outage && !t.hidden.includes('ARRIVED') ? 'arrived' : null;
  if (t.answer || (outage && !isDoubted(outage))) return null;
  if (now < new Date(t.waitUntil).getTime()) return isMine ? 'waiting' : null;
  if (isMine) return 'ask';
  return isManager && now - new Date(t.sentAt).getTime() >= HOUR ? 'late' : 'theirs';
}

/** "Your test", "Tom’s test" or, when that person left, "A test". */
export const whoseTest = ({ byId, byName }: { byId: string | null; byName: string | null }, r: Reader): string =>
  byId && byId === r.userId ? 'Your test' : byName ? `${firstName(byName)}’s test` : 'A test';

function testFailed(n: WhatsAppNumber, { cause, since, test }: NumberOutage, r: Reader): string {
  const state = testState(n, r);
  if (state === 'waiting') return `Testing again until ${clockTime(n.test!.waitUntil)}.`;
  if (state === 'ask') return 'Your new test has not arrived. Does your phone show two ticks?';
  if (cause === 'UNPROVEN') return `Connected since ${momentOf(since, r.now)}, but no message has arrived yet.`;
  return `${test ? `${whoseTest(test, r)} at ${momentOf(test.sentAt, r.now)}` : 'A test'} did not arrive.`;
}

/** The button that opens the steps of the test, where there is a reason for one. */
export function testLabel(n: WhatsAppNumber, r: Reader): string | null {
  const state = testState(n, r);
  if (state === 'waiting') return 'Show the steps';
  if (state === 'ask') return 'Answer';
  const outage = outageOf(n);
  if (isDoubted(outage)) return outage!.cause === 'UNPROVEN' ? 'Send a test' : 'Test again';
  return !outage && n.isActive && n.isConnected && (n.quiet || state === 'late') ? 'Check it' : null;
}

/** Whether the test needs something now. Otherwise reconnecting helps more than testing again. */
export const testComesFirst = (n: WhatsAppNumber, r: Reader): boolean =>
  testState(n, r) === 'ask' || outageOf(n)?.cause === 'UNPROVEN';

/** The notices about a test above the inbox. "Arrived" says nothing new where the notice about the gap says it. */
export function testNotice(n: WhatsAppNumber, r: Reader): Exclude<TestState, 'theirs'> | null {
  const state = testState(n, r);
  if (!state || state === 'theirs') return null;
  // Only the person who sent it can say what the phone shows, so that stays.
  const kind = { waiting: null, ask: null, late: 'LATE', arrived: 'ARRIVED' }[state] as TestNotice | null;
  if (kind && n.test!.hidden.includes(kind)) return null;
  return state === 'arrived' && n.test!.isAgain && n.gap?.to === n.test!.arrivedAt ? null : state;
}

export function testWords(
  n: WhatsAppNumber,
  state: Exclude<TestState, 'theirs'>,
  r: Reader,
): { title: string; text: string; short: ShortText } {
  const { waitUntil, arrivedAt, isAgain, byName } = n.test!;
  switch (state) {
    case 'waiting':
      return {
        title: `${r.name}: waiting for your test message.`,
        text: `We look until ${clockTime(waitUntil)} and tell you here.`,
        short: [r.name, ': waiting for your test'],
      };
    case 'ask':
      return {
        title: `Your test has not arrived on ${r.name}.`,
        text: 'Does your phone show two ticks?',
        short: [r.name, ': your test has not arrived'],
      };
    case 'late':
      return {
        title: `${whoseTest(n.test!, r)} has not arrived on ${r.name}.`,
        text: `${byName ? `${firstName(byName)} has not said` : 'Nobody has said'} if the phone shows two ticks. Send a test yourself to be sure.`,
        short: [r.name, ': a test has not arrived'],
      };
    case 'arrived':
      return isAgain
        ? {
            title: `A message arrived at ${clockTime(arrivedAt!)}.`,
            text: `${r.name} receives messages again.`,
            short: [r.name, ' receives again'],
          }
        : {
            title: `Your test arrived at ${clockTime(arrivedAt!)}.`,
            text: `${r.name} works. It was just a quiet time.`,
            short: [r.name, ' works: your test arrived'],
          };
  }
}

const ABOUT_IT: (TestState | null)[] = ['waiting', 'ask', 'late'];
/** Nothing arrives, and no test says more about it yet. */
export const isQuiet = (n: WhatsAppNumber, r: Reader): boolean =>
  !!n.quiet && n.isActive && n.isConnected && !outageOf(n) && !ABOUT_IT.includes(testState(n, r));

export const quietWords = (n: WhatsAppNumber, { name, now }: Reader): { title: string; text: string; short: ShortText } => ({
  title: `Nothing has arrived on ${name} since ${momentOf(n.quiet!.since, now)}.`,
  text: 'In the same hours of each of the last four weeks, at least 7 customers wrote. It may just be quiet.',
  short: [name, `: nothing since ${momentOf(n.quiet!.since, now)}`],
});

/** Instead of "Last message 16:38", when there is a doubt. */
export function doubtLine(n: WhatsAppNumber, r: Reader): string | null {
  const state = testState(n, r);
  if (outageOf(n)) return null;
  if (state === 'waiting') return `Waiting for your test message until ${clockTime(n.test!.waitUntil)}`;
  if (state && state !== 'arrived') return `${whoseTest(n.test!, r)} has not arrived yet`;
  return n.isActive && n.isConnected && n.quiet ? `Nothing since ${momentOf(n.quiet.since, r.now)}, unusual` : null;
}

// ---------- it works again ----------

export const isFetched = ({ result }: Pick<NumberGap, 'result'>): boolean => result === 'ALL' || result === 'PART';

/** Next to a new loss there is one notice for both. */
export function gapBesides(gap: NumberGap, { now }: Reader): string {
  if (gap.result === 'FETCHING') return `Fetching the messages since ${momentOf(gap.from, now)}…`;
  if (!isFetched(gap)) return `Messages ${spanOf(gap.from, gap.to, now)} may be missing too.`;
  return gap.waiting ? `${plural(gap.waiting, 'customer')} who wrote before that still wait${gap.waiting === 1 ? 's' : ''} for an answer.` : '';
}

export function gapWords(n: WhatsAppNumber, gap: NumberGap, r: Reader): { title: string; text: string; short: ShortText } {
  const back = `${r.name} ${gap.cause === 'TEST' && !outageOf(n) ? 'receives messages again' : 'is connected again'}`;
  const phone = hasPhone(n);
  if (gap.result === 'FETCHING') {
    return {
      title: `${back}.`,
      text: [
        `Fetching the messages since ${momentOf(gap.from, r.now)}…`,
        n.phoneApp ? 'Usually minutes, sometimes a day.' : 'Usually minutes.',
        `Urgent? ${r.isManager ? 'Look on the phone.' : `Ask ${r.helpers} to look on the phone.`}`,
      ].join(' '),
      short: [r.name, ': fetching messages'],
    };
  }
  if (isFetched(gap)) {
    const { wrote, waiting } = gap;
    const who = plural(wrote, 'customer');
    const text = !wrote
      ? r.isManager
        ? gap.result === 'ALL'
          ? 'Nobody wrote meanwhile.'
          : 'We found nobody who wrote meanwhile.'
        : 'Nobody in your chats wrote meanwhile.'
      : !waiting
        ? `${who} wrote meanwhile. Nobody still waits for an answer.`
        : `${who} wrote meanwhile${waiting < wrote ? `, and ${waiting} still wait${waiting === 1 ? 's' : ''}` : ''}. ${answerHow(n, r)}`;
    return {
      title: `${back}.`,
      text: gap.result === 'PART' ? `${text} Some messages from that time may still be missing.` : text,
      short: waiting ? ['', `${plural(waiting, 'customer')} wrote meanwhile`] : [back, ''],
    };
  }
  const came =
    gap.result === 'NOT_SHARED'
      ? 'Meta says the chats were not shared.'
      : gap.wrote
        ? 'Only some messages from that time came.'
        : 'Nothing was fetched from that time.';
  const mine = gap.checkerId === r.userId;
  const checks = !phone
    ? 'Customers who wrote then may have to write again.'
    : mine
      ? `Please look on ${thePhone(n)} for customers who still wait.`
      : gap.checkerName
        ? `${firstName(gap.checkerName)} looks on the phone for customers who still wait.`
        : `Nobody looks on the phone yet${r.isManager ? '' : `. ${capital(r.helpers)} can do it`}.`;
  return {
    title: `${back}, but messages ${spanOf(gap.from, gap.to, r.now)} may be missing here.`,
    text: `${came} ${checks}`,
    short: mine ? ['', 'Messages may be missing. You check the phone'] : [r.name, ': messages may be missing'],
  };
}

/** Customers who wrote meanwhile cannot be answered from a number that is also in the phone app until they write again. */
const answerHow = (n: WhatsAppNumber, r: Reader): string =>
  !n.phoneApp ? 'They can be answered here.' : r.isManager ? `Answer on ${thePhone(n)}.` : `${capital(r.helpers)} can answer on the phone.`;

/** Beside a message that was not sent, instead of "Try again". */
export function whyNotSent(n: WhatsAppNumber, name: string, manages: boolean): string {
  const cause = outageOf(n)?.cause;
  if (cause === 'BLOCKED') return `WhatsApp has blocked sending from ${name}.`;
  if (cause === 'ACCESS') return manages ? `Renew the access for ${name} first.` : `Ask an admin to renew the access for ${name}.`;
  return manages ? `Reconnect ${name} first.` : `Ask an admin to reconnect ${name}.`;
}

/** One line in a chat, at the moment the number worked again. */
export function gapEvent(gap: ChatGap, now: number): string {
  const came =
    gap.result === 'FETCHING'
      ? 'We are fetching the messages from that time.'
      : isFetched(gap)
        ? gap.result === 'ALL'
          ? 'Messages from that time were added later.'
          : 'Some messages from that time were added later. Others may still be missing.'
        : 'Messages from that time may be missing here.';
  const checked = gap.checkedAt && gap.checkedByName;
  return [
    `Nothing arrived ${spanOf(gap.from, gap.to, now)}. ${came}`,
    checked && `${firstName(gap.checkedByName!)} checked the phone at ${momentOf(gap.checkedAt!, now)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** One line for the Numbers page. Null when there is nothing left to say. */
export function gapLine(gap: NumberGap, n: WhatsAppNumber, r: Reader): string | null {
  if (isFetched(gap)) return null;
  if (gap.result === 'FETCHING') return `Fetching the messages since ${momentOf(gap.from, r.now)}…`;
  const looks = !hasPhone(n) ? '' : gap.checkerId === r.userId ? ' You look on the phone.' : gap.checkerName ? ` ${firstName(gap.checkerName)} looks on the phone.` : '';
  return `Messages ${spanOf(gap.from, gap.to, r.now)} may be missing.${looks}`;
}

/** "Last message 16:38" or "Last message yesterday, 17:45". */
export const lastMessage = (n: WhatsAppNumber, now: number): string | null =>
  n.lastInboundAt && `Last message ${momentOf(n.lastInboundAt, now)}`;

/** "Since 14:10, today." */
export function sinceLine({ since }: NumberOutage, now: number): string {
  const [day, time] = momentOf(since, now).split(', ');
  return time ? `Since ${time}, ${day}.` : `Since ${clockTime(since)}, today.`;
}
