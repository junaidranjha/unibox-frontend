import type { WhatsAppNumber } from '@/types/api';
import { plain } from './forms';

/** Longer names are cut on a phone, so numbers whose names begin alike look the same there. */
const ALWAYS_READABLE = 12;
const nameOf = (n: WhatsAppNumber): string => plain(n.displayName).toLowerCase();
const startOf = (n: WhatsAppNumber): string => nameOf(n).slice(0, ALWAYS_READABLE);

/**
 * What tells a number apart from others whose name is the same or begins alike, or null when its name is
 * enough. Meta gives all numbers of one business the same name, and colour alone must never be the only
 * difference.
 * "··1999" is the end of its phone number. Without a different one it is the end of its Meta or QR id,
 * which is the same for everybody in the team.
 */
export function numberTail(n: WhatsAppNumber, all: WhatsAppNumber[] = []): string | null {
  const twins = all.filter((o) => o.id !== n.id && startOf(o) === startOf(n));
  if (twins.length === 0) return null;
  const digits = (o: WhatsAppNumber): string => o.displayPhone.replace(/\D/g, '');
  const phone = ending(digits(n), twins.map(digits));
  if (phone) return `··${phone}`;
  return `ID ··${ending(n.phoneNumberId, twins.map((o) => o.phoneNumberId)) ?? n.phoneNumberId}`;
}

/** The last four characters, or as many as it takes to differ from all others. */
function ending(value: string, others: string[]): string | null {
  for (let length = 4; length < Math.max(5, value.length + 1); length++) {
    const end = value.slice(-length);
    if (end && others.every((o) => o.slice(-length) !== end)) return end;
  }
  return null;
}

/** The tail repeats a phone number that is already written next to the name. */
export const isPhoneTail = (tail: string): boolean => tail.startsWith('··');

/** A number's name in a sentence or label. On its own, use NumberTag or NumberName. */
export function numberName(n: WhatsAppNumber, all?: WhatsAppNumber[]): string {
  const tail = numberTail(n, all);
  return tail ? `${n.displayName}\u00a0${tail.replace(' ', '\u00a0')}` : n.displayName;
}

/** What to type before deleting a number: its name, with the digits shown when another has that name. */
export function nameToType(n: WhatsAppNumber, all: WhatsAppNumber[] = []): string {
  const name = n.displayName.trim();
  if (!name) return n.displayPhone;
  const shared = all.some((o) => o.id !== n.id && nameOf(o) === nameOf(n));
  return shared ? `${name} ${numberTail(n, all)?.replace('··', '')}` : name;
}
