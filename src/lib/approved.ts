import { differenceInCalendarDays, format, isSameYear } from 'date-fns';
import { toast } from 'sonner';
import type { ApprovedMessage, ApprovedMessages, ApprovedNews, ApprovedState, DoneBy } from '@/types/api';
import { clockTime, firstName } from './format';

/** What to say about approved messages. Only what Meta told us: no prices, and no guess about its reasons. */

export const APPROVED_PAGE = '/settings/approved-messages';
/** No amounts: they depend on the customer's country, and Meta offers no way to ask for them. */
export const PRICES = 'https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing';
export const WHATSAPP_MANAGER = 'https://business.facebook.com/latest/whatsapp_manager/message_templates';

/** What one customer can get, among the loaded data. */
export const approvedForKey = (conversationId: string): string[] => ['approved-for', conversationId];

/** What can be sent to somebody new, among the loaded data. */
export const NEW_CHAT_OPTIONS = ['new-chat-options'];

/** Said wherever somebody meets approved messages for the first time. */
export const MEET =
  'WhatsApp lets you write in your own words for 24 hours after a customer writes. Later you need a message WhatsApp has approved. A new one can take a day to be approved.';

/**
 * Meta did not say whether it took a message. Looking in WhatsApp helps only where a phone shows the chat; everywhere
 * else, people have to know what a second one would mean.
 */
export function doubtWords(reason: string | null | undefined, { who, isApproved, onPhone }: { who: string; isApproved: boolean; onPhone: boolean }): string {
  if (reason && onPhone && !isApproved) return reason;
  return `We could not confirm whether this was sent. If you send it again, ${who} may get it twice${isApproved ? ', and you may pay twice' : ''}.`;
}

/** What somebody has to do something about comes first. */
const ORDER: ApprovedState[] = [
  'decide', 'turns', 'ends', 'refused', 'off', 'gone', 'archived', 'draft', 'sending', 'paused', 'waiting', 'ready',
];
/** Of the prepared ones, the most useful first. */
const PURPOSES: ApprovedMessage['purpose'][] = ['ASKED_US', 'FIRST_MESSAGE', 'ASK_NUMBER', null];
export const byUrgency = (a: ApprovedMessage, b: ApprovedMessage): number =>
  ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || PURPOSES.indexOf(a.purpose) - PURPOSES.indexOf(b.purpose);

const NEEDS_YOU: ApprovedState[] = ['decide', 'turns', 'ends', 'refused', 'off', 'gone', 'archived'];
export const needingYou = (all: ApprovedMessages): number =>
  all.accounts.flatMap((a) => a.messages).filter((m) => NEEDS_YOU.includes(m.state)).length;

/** "27 December" */
export const dateWords = (iso: string, now: number): string =>
  format(new Date(iso), isSameYear(iso, now) ? 'd MMMM' : 'd MMMM yyyy');

/** "today", "yesterday", "on Tuesday", "on 3 December" */
export function dayWords(iso: string, now: number): string {
  const days = differenceInCalendarDays(now, iso);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `on ${days < 7 ? format(new Date(iso), 'EEEE') : dateWords(iso, now)}`;
}
export const whenWords = (iso: string, now: number): string => `${dayWords(iso, now)} at ${clockTime(iso)}`;

/** When a change comes that Meta announced: "tomorrow", "18:00 today", "3 January". Null when it did not say. */
export function comingDay(iso: string | null, now: number): string | null {
  if (!iso) return null;
  const days = differenceInCalendarDays(iso, now);
  return days <= 0 ? `${clockTime(iso)} today` : days === 1 ? 'tomorrow' : dateWords(iso, now);
}

const STATES: Record<Exclude<ApprovedState, 'turns' | 'ends'>, string> = {
  draft: 'Not sent yet',
  sending: 'Not confirmed yet',
  waiting: 'Waiting for WhatsApp',
  refused: 'Refused',
  decide: 'Approved. You decide: costs more, as advertising.',
  ready: 'Ready',
  paused: 'Paused',
  off: 'Switched off',
  archived: 'Put away by WhatsApp',
  gone: 'No longer at WhatsApp',
};
/** The state in a few words. `short` is for a phone. */
export function stateWords({ state, changesAt }: ApprovedMessage, now: number): { text: string; short?: string } {
  if (state === 'decide') return { text: STATES.decide, short: 'Approved. You decide: advertising.' };
  if (state !== 'turns' && state !== 'ends') return { text: STATES[state] };
  const then = state === 'turns' ? 'Advertising' : 'Refused';
  const day = comingDay(changesAt, now);
  return { text: `Ready ${day === 'tomorrow' ? 'today' : 'now'}. ${then} ${day ? `from ${day}` : 'soon'}.` };
}

/** Why Meta refused it, and what helps. Its own words for this say very little, so ours say no more. */
export function refusalWords(refusal: ApprovedMessage['refusal']): { why: string; fix: string } {
  const usual =
    'the text asks for a card number, a password or an ID number; it sounds like a threat; or a link does not work.';
  switch (refusal?.reason) {
    case 'ABUSIVE_CONTENT':
    case 'PROMOTIONAL':
    case 'SCAM':
      return { why: 'WhatsApp says this text breaks its rules, but not how.', fix: `Often it is one of these: ${usual}` };
    case 'INCORRECT_CATEGORY':
    case 'TAG_CONTENT_MISMATCH':
      return {
        why: 'WhatsApp says this is another kind of message than we asked for.',
        fix: 'Name the booking, order or question it is about. Leave out offers, news and sign-in codes.',
      };
    case 'INVALID_FORMAT':
      return {
        why: 'WhatsApp says something is wrong with the form of this text.',
        fix: refusal.advice ? `Its advice: “${refusal.advice}”` : 'Look at the blanks and at anything unusual, such as signs or many empty lines.',
      };
    default:
      return { why: 'WhatsApp gave no exact reason.', fix: `Often it is one of these: ${usual}` };
  }
}

type Account = ApprovedMessages['accounts'][number];

/** Meta says that ordinary messages were really advertising. First it warns, then it limits them, then it charges for all as advertising. */
export function warningWords({ kind, at, until }: NonNullable<Account['warning']>, now: number): { title: string; text: string } {
  const end = until ? ` until ${dateWords(until, now)}` : ' for now';
  const leaveOut = 'Leave offers and news out of your messages.';
  switch (kind) {
    case 'WARNED':
      return {
        title: `WhatsApp warned you about these messages ${dayWords(at, now)}`,
        text: `It says that some were really advertising. If that goes on, it lets you send only a few a day, and then counts all of them as advertising. ${leaveOut}`,
      };
    case 'LIMITED':
      return {
        title: `WhatsApp lets only some of these messages through each day${end}`,
        text: `It says that some were really advertising. If that goes on, it counts all of them as advertising. ${leaveOut}`,
      };
    case 'SUSPENDED':
      return {
        title: `WhatsApp counts all these messages as advertising${end}`,
        text: `They cost more, because WhatsApp says that some were really advertising. ${leaveOut}`,
      };
  }
}

/** Meta counts more than we can see, so ours is the least it can be. */
export const limitWords = ({ perDay, used }: NonNullable<Account['limit']>): string =>
  `WhatsApp lets you write first to ${perDay.toLocaleString('en')} people in 24 hours, from all numbers of one Meta business together. ${
    used > 0 ? `You have written to at least ${used.toLocaleString('en')}. ` : ''
  }Answers to people who wrote in the last 24 hours do not count.`;

/** "Olivia" */
export const doneBy = ({ name }: DoneBy): string => (name ? firstName(name) : 'Somebody who left');

/** "Olivia, Ben or Sam" */
export function namesOf(names: string[]): string {
  const first = [...new Set(names.map(firstName))];
  return first.length < 2 ? (first[0] ?? 'an admin') : `${first.slice(0, -1).join(', ')} or ${first.at(-1)}`;
}

export const rowId = (id: string): string => `approved-${id}`;
/** Its row on the page, for the keyboard. */
export const rowOf = (id: string): HTMLElement | null => document.getElementById(rowId(id));

const UNDO_MS = 8_000;
/** The last notice about each message. */
const notices = new Map<string, string | number>();
/**
 * Say something about one message. It takes the place of the notice before it. Never reuse that one's id:
 * sonner would keep its button, and an old "Undo" would then undo something else.
 */
export function sayOf(id: string, text: string, { isBad, undo }: { isBad?: boolean; undo?: () => void } = {}): void {
  closeNotice(id);
  const options = {
    className: noticeClass(id),
    onAutoClose: () => leaveNotice(id),
    ...(undo && {
      duration: UNDO_MS,
      action: { label: 'Undo', onClick: () => { leaveNotice(id); undo(); } },
    }),
  };
  notices.set(id, (isBad ? toast.error : toast)(text, options));
}
const noticeClass = (id: string): string => `notice-${id}`;
/** Its button is about to go: the keyboard goes on at the message, or where it was before. */
function leaveNotice(id: string): void {
  const at = document.activeElement;
  if (!(at instanceof HTMLElement) || !at.closest(`.${noticeClass(id)}`)) return;
  at.blur(); // sonner puts the keyboard back where it was
  rowOf(id)?.focus();
}
function closeNotice(id: string): void {
  leaveNotice(id);
  const old = notices.get(id);
  if (old !== undefined) toast.dismiss(old); // without an id it would close every notice
  notices.delete(id);
}

/** Tell an owner or admin what became of a message, wherever they are in the app. */
export function sayApprovedNews({ id, name, was, state, isAdvertising }: ApprovedNews): void {
  const isHere = location.pathname === APPROVED_PAGE;
  const see = isHere ? '' : ' See Settings, under Approved messages.';
  const decide = isHere ? ' You decide if your team may use it.' : ' Decide in Settings, under Approved messages.';
  const isAnswer = was === 'waiting' || was === 'sending';
  const isAfterAll = ['draft', 'refused', 'off', 'archived', 'gone'].includes(was); // the last news was bad
  const say = (text: string): void => sayOf(id, text);
  const sayBad = (text: string): void => sayOf(id, text, { isBad: true });
  switch (state) {
    case 'sending':
    case 'waiting':
      return; // whoever sent it was told
    case 'ready':
      if (was === 'paused') say(`WhatsApp ended the pause of “${name}”. Your team can use it again.`);
      else if (isAfterAll) say(`WhatsApp approved “${name}” after all. Your team can use it now.`);
      else if (isAnswer || was === 'decide') {
        say(`WhatsApp approved “${name}”${isAdvertising ? ' as advertising' : ''}. Your team can use it now.`);
      } else closeNotice(id); // it is out of date
      return;
    case 'decide':
      if (isAnswer) say(`WhatsApp approved “${name}”, but as advertising.${decide}`);
      else if (isAfterAll) say(`WhatsApp approved “${name}” after all, but as advertising.${decide}`);
      else if (was === 'paused') say(`WhatsApp ended the pause of “${name}”. It counts as advertising.${decide}`);
      else say(`WhatsApp now counts “${name}” as advertising.${decide}`);
      return;
    case 'turns':
      return say(`WhatsApp will soon count “${name}” as advertising.${decide}`);
    case 'ends':
      return say(`WhatsApp will soon refuse “${name}”.${see}`);
    case 'refused':
      return sayBad(`WhatsApp refused “${name}”.${see}`);
    case 'off':
      return sayBad(`WhatsApp switched off “${name}”.${see}`);
    case 'paused':
      return sayBad(`WhatsApp paused “${name}”.${see}`);
    case 'archived':
      return sayBad(`WhatsApp put “${name}” away. Nobody can send it now.${see}`);
    case 'gone':
      return sayBad(`WhatsApp no longer has “${name}”. Nobody can send it any more.${see}`);
    case 'draft':
      return sayBad(`WhatsApp did not get “${name}”.${isHere ? ' Send it again.' : ' Send it again in Settings, under Approved messages.'}`);
  }
}
