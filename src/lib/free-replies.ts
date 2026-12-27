import type { FreeReplies, WhatsAppNumber } from '@/types/api';
import { firstName, momentOf } from './format';
import { capital, type Reader, type ShortText } from './number-problems';
import { phoneWith } from './phone-app';

/** Words for the replies that Meta gives every official number for free each month. Prices are only on Meta's page. */

export const FREE_REPLIES = 1000;
/** Both in a new tab. The first is Meta's own list, which changes. */
export const META_PRICES = 'https://business.whatsapp.com/products/platform-pricing#rates';
export const META_PAYMENT = 'https://business.facebook.com/latest/billing_hub/payment_methods/';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** On the clock of the account at Meta, so near midnight it can be another month than here. */
export const monthOf = ({ month }: FreeReplies): string => MONTHS[Number(month.slice(5)) - 1]!;
export const nextMonthOf = ({ month }: FreeReplies): string => MONTHS[Number(month.slice(5)) % 12]!;

export const count = (n: number): string => n.toLocaleString('en');
const isAll = (f: FreeReplies): boolean => f.used >= FREE_REPLIES;
/** "840", or "at most 840" when some may have been used before we counted. */
export const leftOf = (f: FreeReplies): string => `${f.countedFrom ? 'at most ' : ''}${count(Math.max(0, FREE_REPLIES - f.used))}`;

/** On the Numbers page. On a phone "of 1,000" would break the line. */
export function freeLine(f: FreeReplies, isPhone: boolean): string {
  switch (f.state) {
    case 'OUT':
      return 'Free replies used up';
    case 'REFUSED':
      return 'Replies are not delivered';
    case 'PAID':
      return 'Free replies used, Meta now charges';
    case 'UNKNOWN':
      return 'Free replies: not counted right now';
    default:
      return capital(`${leftOf(f)}${isPhone ? '' : ' of 1,000'} free replies left`);
  }
}

/** What it means now, in the window. Empty: we do not know enough to say that there is nothing to do. */
export function freeMeaning(f: FreeReplies, isManager: boolean): string {
  switch (f.state) {
    case 'FINE':
      return f.countedFrom ? '' : 'Nothing to do.';
    case 'LOW':
      return f.countedFrom ? '' : 'Nothing to do yet.';
    case 'ENDING':
      return isManager ? 'Decide now what happens after 1,000.' : 'Nearly all used.';
    case 'OUT':
      return 'All used. Without a payment method at Meta, the next replies are not delivered.';
    case 'REFUSED':
      return isAll(f)
        ? 'All used, and Meta did not deliver a reply.'
        : 'Meta did not deliver a reply, because it has no payment method that works for this number.';
    case 'PAID':
      return 'All used. Meta charges your company for each reply it delivers.';
    default:
      return 'We can’t count them right now, and look again by ourselves.';
  }
}

/** "960", or "At least 960" when some may have been used before we counted. */
export const usedOf = (f: FreeReplies): string => `${f.countedFrom && !isAll(f) ? 'At least ' : ''}${count(Math.min(f.used, FREE_REPLIES))}`;
/** The number itself says more than a count that we know to be too low. */
export const isCountShown = (f: FreeReplies): boolean => f.state !== 'UNKNOWN' && (f.state !== 'REFUSED' || isAll(f));

/** "Priya asked them at 14:02." Not once it is settled. */
export function freeAsked({ state, askedAt, askedById, askedByName }: FreeReplies, r: Reader): string {
  if (state !== 'OUT' && state !== 'REFUSED') return '';
  const asker = askedById === r.userId ? 'You' : askedByName && firstName(askedByName);
  return askedAt && asker ? `${asker} asked ${r.isManager ? 'for help' : 'them'} at ${momentOf(askedAt, r.now)}.` : '';
}

/** Above the reply box, for people whose reply may not arrive. Null: nothing stands in its way. */
export function freeNotice(n: WhatsAppNumber, f: FreeReplies | null | undefined, r: Reader): { title: string; short: ShortText; text: string } | null {
  if (f?.state !== 'OUT' && f?.state !== 'REFUSED') return null;
  const isOut = f.state === 'OUT';
  const used = `${r.name} has used its 1,000 free replies for ${monthOf(f)}.`;
  const why = isOut
    ? `${used} From now on Meta, WhatsApp’s owner, needs a payment method.`
    : `${isAll(f) ? `${used} ` : ''}Meta, WhatsApp’s owner, has no payment method that works for ${isAll(f) ? 'it' : r.name}.`;
  const phone = phoneWith(n);
  const how = !r.isManager
    ? `${capital(r.helpers)} can add one${n.phoneApp ? ', or answer on the phone for free' : ''}.`
    : n.phoneApp
      ? `Answering on the phone${phone ? ` ${phone}` : ''} is free and still works.`
      : '';
  return {
    title: isOut ? 'Your reply may not be delivered' : 'Replies from here are not delivered',
    short: ['', isOut ? 'Your reply may not be delivered' : 'Replies are not delivered'],
    text: [why, how, !r.isManager && freeAsked(f, r)].filter(Boolean).join(' '),
  };
}

/** Above the inbox, for owners and admins. */
export function freeStrip(f: FreeReplies, { name }: Reader): { title: string; short: ShortText; text: string; hideLabel: string } | null {
  if (f.isHidden) return null;
  if (f.state === 'REFUSED') {
    return {
      title: `Replies from ${name} are not delivered.`,
      short: [name, ': replies not delivered'],
      text: isAll(f)
        ? `Its free replies for ${monthOf(f)} are used up, and Meta has no payment method for it that works.`
        : 'Meta has no payment method for it that works.',
      hideLabel: `Hide this for ${name}`,
    };
  }
  const hideLabel = `Hide this until ${nextMonthOf(f)}`;
  if (f.state === 'OUT') {
    return {
      title: `Replies from ${name} may not be delivered.`,
      short: [name, ': replies may not be delivered'],
      text: `Its 1,000 free replies for ${monthOf(f)} are used up. Now Meta charges your company for each reply, or delivers none if it has no payment method from you.`,
      hideLabel,
    };
  }
  if (f.state !== 'ENDING') return null;
  return {
    title: `${name} has ${leftOf(f)} free replies left this month.`,
    short: [name, `: ${leftOf(f)} free replies left`],
    text: 'After that Meta charges your company for each reply, or delivers none if it has no payment method from you.',
    hideLabel,
  };
}

/** Beside the automatic messages of a number, which count too. Null: it has no limit. */
export function autoCost(f: FreeReplies | null | undefined): string | null {
  if (f === null) return null;
  const after = 'After that Meta charges for it, or delivers nothing if you have no payment method there.';
  if (!f || f.state === 'UNKNOWN') return `Each one uses one of the 1,000 free replies this number has every month. ${after}`;
  switch (f.state) {
    case 'OUT':
      return `This number has used its 1,000 free replies for ${monthOf(f)}. Without a payment method at Meta, automatic messages are not delivered either.`;
    case 'REFUSED':
      return 'Meta has no payment method that works for this number, so automatic messages are not delivered either.';
    case 'PAID':
      return `This number has used its 1,000 free replies for ${monthOf(f)}, so Meta charges for each one it delivers.`;
    default:
      return f.countedFrom
        ? `Each one uses a free reply. This number has ${leftOf(f)} left in ${monthOf(f)}. ${after}`
        : `Each one uses one of the ${leftOf(f)} free replies this number has left in ${monthOf(f)}. ${after}`;
  }
}
