import { differenceInCalendarDays } from 'date-fns';
import type { Conversation, WhatsAppNumber } from '@/types/api';
import { clockTime } from './format';
import { capital, thePhone, type Reader } from './number-problems';

/** WhatsApp's 24 hours to answer a customer in your own words. QR numbers have no such limit. */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Before that nobody needs to think about it. */
const SOON = 4 * HOUR;
const NO_BREAK = '\u00a0';

type ReplyTime = Pick<Conversation, 'canReply' | 'canReplyUntil' | 'replyBlock'>;

/** Milliseconds left to answer, once that is little. Null when there is plenty, no limit, or nothing left. */
export function timeLeft({ canReply, canReplyUntil }: ReplyTime, now: number): number | null {
  if (!canReply || !canReplyUntil) return null;
  const left = new Date(canReplyUntil).getTime() - now;
  return left > 0 && left <= SOON ? left : null;
}

/** "3 hr 20 min", "2 hr", "12 min" */
export function leftTime(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / MINUTE));
  const hours = Math.floor(minutes / 60);
  return [hours > 0 && `${hours} hr`, minutes % 60 > 0 && `${minutes % 60} min`].filter(Boolean).join(' ');
}
/** For the chat list: "3 hr", "12 min". Never more than there is. */
export const leftShort = (ms: number): string => (ms < HOUR ? leftTime(ms) : `${Math.floor(ms / HOUR)} hr`);

/** A row in the details of a chat. Null when there is no limit. */
export function replyUntil({ canReply, canReplyUntil, replyBlock }: ReplyTime, now: number): [string, string] | null {
  if (!canReply && replyBlock !== 'TOO_LATE') return ['You can answer', 'When they write'];
  if (canReply && !canReplyUntil) return null;
  if (!canReply || new Date(canReplyUntil!).getTime() <= now) return ['Reply until', 'Time is over'];
  const day = differenceInCalendarDays(canReplyUntil!, now) > 0 ? 'Tomorrow' : 'Today';
  return ['Reply until', `${day}, ${clockTime(canReplyUntil!)}`];
}

/** For the time left in the chat list. */
export const laterHint = (n: WhatsAppNumber | undefined, hasApproved: boolean): string =>
  hasApproved
    ? 'To write in your own words. Later you need an approved message.'
    : n?.phoneApp
      ? 'To answer here. Later only on the phone, or here when they write again.'
      : 'To answer. Later you have to wait until they write again.';

/** What works when the time is over. */
export function laterWords(customer: string, n: WhatsAppNumber, r: Reader, hasApproved: boolean): string {
  if (hasApproved) return `Later you need an approved message${n.phoneApp ? ', or the phone' : ''}.`;
  if (!n.phoneApp) return `Later you can answer when ${customer} writes again.`;
  return r.isManager
    ? `Later you can answer on the phone, or here when ${customer} writes again.`
    : `Later ${r.helpers} can answer on the phone, or you here when ${customer} writes again.`;
}

/** The time ended while somebody was writing. */
export function heldWords(
  block: Conversation['replyBlock'],
  customer: string,
  n: WhatsAppNumber,
  r: Reader,
  canChoose: boolean,
): { title: string; text: string } {
  const next = canChoose
    ? `To answer now, choose an approved message${n.phoneApp ? ', or use the phone' : ''}.`
    : !n.phoneApp
      ? `You can send it when ${customer} writes again.`
      : r.isManager
        ? `To answer now, use ${thePhone(n)}.`
        : `${capital(r.helpers)} can answer on the phone.`;
  return {
    title:
      block === 'TOO_LATE'
        ? 'The 24 hours are over'
        : block === 'NOT_SINCE'
          ? `${r.name} was connected again`
          : 'WhatsApp does not let you answer now',
    text: `Finish writing, we keep it. ${next}`,
  };
}

/** Instead of the reply box, where approved messages exist. Only WhatsApp is behind this, so it says why. */
export function overTitle(block: Conversation['replyBlock'], customer: string, r: Reader): string {
  switch (block) {
    case 'NOT_YET':
      return `${customer} has not written to you yet`;
    case 'NOT_SINCE':
      return `${customer} has not written since ${r.name} was connected again`;
    case 'REFUSED':
      return `WhatsApp says that ${customer} last wrote more than 24 hours ago`;
    default:
      return `More than 24 hours since ${customer} last wrote`;
  }
}

/** The phone has no such limit, and costs nothing. */
export const phoneToo = (n: WhatsAppNumber, r: Reader): string =>
  !n.phoneApp ? '' : r.isManager ? ` You can also answer on ${thePhone(n)}, at no cost.` : ` ${capital(r.helpers)} can also answer on the phone, at no cost.`;

/** Instead of the reply box. */
export function replyClosed(
  block: Conversation['replyBlock'],
  customer: string,
  phone: string,
  n: WhatsAppNumber,
  r: Reader,
): { title: string; text: string } {
  const tooLate = `More than 24 hours since ${customer} last wrote`;
  if (!n.phoneApp) {
    if (block === 'TOO_LATE') {
      return {
        title: tooLate,
        text: `WhatsApp lets you write in your own words for 24 hours after a customer writes. You can answer here when ${customer} writes again.${phone && ` If it is urgent, call ${phone.replaceAll(' ', NO_BREAK)}.`}`,
      };
    }
    return block === 'REFUSED'
      ? {
          title: `You can answer when ${customer} writes again`,
          text: `WhatsApp did not take the last message. It says that ${customer} last wrote more than 24 hours ago.`,
        }
      : {
          title: `You can answer when ${customer} writes`,
          text: 'WhatsApp lets you write in your own words only after a customer writes.',
        };
  }
  const elsewhere = `${capital(r.helpers)} can answer on the phone.`;
  if (block === 'TOO_LATE') {
    return {
      title: tooLate,
      text: `WhatsApp now only lets you answer on ${r.isManager ? thePhone(n) : 'the phone'}. ${r.isManager ? '' : `${elsewhere} `}When ${customer} writes, you can answer here again.`,
    };
  }
  const again = block === 'NOT_YET' ? '' : ' again';
  const since =
    block === 'REFUSED'
      ? 'WhatsApp does not let you answer from here yet.'
      : `${customer} has not written since ${r.name} was connected${again}.`;
  return r.isManager
    ? { title: `Answer on ${thePhone(n)}`, text: `${since} When ${customer} writes${block === 'REFUSED' ? ' again' : ''}, you can answer here.` }
    : { title: `You can answer when ${customer} writes${again}`, text: `${since} ${elsewhere}` };
}
