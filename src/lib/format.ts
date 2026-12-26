import { differenceInCalendarDays, format, isSameYear } from 'date-fns';
import type { Contact, Conversation, WhatsAppNumber } from '@/types/api';
import { plainWords } from './formatting';
import { formatPhone } from './utils';

/** Customers choose their own name, and some consist only of spaces or invisible characters. */
const VISIBLE = /[^\s\p{C}\p{Default_Ignorable_Code_Point}\u2800]/u;
const chosenName = (c: Contact): string | undefined =>
  [c.name, c.phoneBookName, c.profileName].find((name): name is string => !!name && VISIBLE.test(name));

export const contactName = (contact: Contact): string => chosenName(contact) ?? formatPhone(contact.waId);

export const isUnnamed = (contact: Contact): boolean => !chosenName(contact);

export const firstName = (name: string): string =>
  name.startsWith('+') ? name : (name.split(/\s+/)[0] ?? name);

export const clockTime = (iso: string): string => format(new Date(iso), 'HH:mm');

/** "14:05" today, then "Yesterday", "Tue", "3 Dec", "3 Dec 2025". */
export function listTime(iso: string, now: number): string {
  const date = new Date(iso);
  const days = differenceInCalendarDays(now, date);
  if (days <= 0) return format(date, 'HH:mm');
  if (days === 1) return 'Yesterday';
  if (days < 7) return format(date, 'EEE');
  return format(date, isSameYear(date, now) ? 'd MMM' : 'd MMM yyyy');
}

/** "14:05" today, then "yesterday, 14:05", "Tuesday, 14:05", "3 December, 14:05". For use inside a sentence. */
export function momentOf(iso: string, now: number): string {
  const days = differenceInCalendarDays(now, new Date(iso));
  const day = dayTitle(iso, now).replace(/^.*, /, '');
  return days <= 0 ? clockTime(iso) : `${days === 1 ? 'yesterday' : day}, ${clockTime(iso)}`;
}

/** A moment to come: "18:00" today, "24 December" later. */
export function dayOrTime(iso: string, now: number): string {
  const date = new Date(iso);
  if (differenceInCalendarDays(date, now) <= 0) return clockTime(iso);
  return format(date, isSameYear(date, now) ? 'd\u00a0MMMM' : 'd\u00a0MMMM yyyy');
}

/** "from 14:06 to 16:41", with the day where it is not today. */
export function spanOf(from: string, to: string, now: number): string {
  const sameDay = differenceInCalendarDays(new Date(from), new Date(to)) === 0;
  const end = momentOf(to, now);
  return `from ${momentOf(from, now)} to ${sameDay ? clockTime(to) : end.includes(', ') ? end : `today, ${end}`}`;
}

/** "Nora", "Nora or Priya", "Nora, Priya or Tom". */
export const listOf = (names: string[], word: 'or' | 'and'): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`;

export function dayTitle(iso: string, now: number): string {
  const date = new Date(iso);
  const days = differenceInCalendarDays(now, date);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return format(date, 'EEEE');
  return format(date, isSameYear(date, now) ? 'EEEE, d MMMM' : 'd MMMM yyyy');
}

/** How long someone has been waiting: "12 min", "3 hr", "2 days". */
export function waitTime(since: string, now: number): string {
  const minutes = Math.max(1, Math.floor((now - new Date(since).getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr`;
  return plural(Math.floor(hours / 24), 'day');
}

export const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

export function fileSize(bytes: number): string {
  return bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
}

/** What this person has not sent yet in a chat. */
export interface Unsent {
  outgoing?: { text: string; file?: File; error?: string };
  draft?: string;
  file?: File;
  noteDraft?: string;
}

/** The second line of a chat in the list. */
export function previewLine(
  c: Conversation,
  viewerId: string | undefined,
  number: WhatsAppNumber | undefined,
  { outgoing, draft, file, noteDraft }: Unsent = {},
): { text: string; failed: boolean } {
  if (outgoing) {
    const text = outgoing.text || outgoing.file?.name || '';
    return outgoing.error
      ? { text: `Not sent: ${text}`, failed: true }
      : { text: `Sending: ${text}`, failed: false };
  }
  if (draft?.trim() || file) return { text: `Draft: ${draft?.trim() || file?.name}`, failed: false };
  if (noteDraft?.trim()) return { text: `Draft note: ${noteDraft.trim()}`, failed: false };
  if (c.lastNote) return { text: `Note: ${c.lastNote.text}`, failed: false };
  const text = plainWords(c.lastMessagePreview ?? '') || 'No messages yet';
  const last = c.lastMessage;
  if (!last || last.direction === 'INBOUND') return { text, failed: false };
  if (last.unconfirmed) return { text: `Not confirmed: ${text}`, failed: true };
  if (last.status === 'FAILED') return { text: `Not sent: ${text}`, failed: true };
  if (last.sentByUserId && last.sentByUserId === viewerId) return { text: `You: ${text}`, failed: false };
  // Sent from the phone: we know the number, not the person.
  const sender = last.senderName ? firstName(last.senderName) : number?.displayName;
  return { text: sender ? `${sender}: ${text}` : text, failed: false };
}

export const ROLE_NAMES = { OWNER: 'Owner', ADMIN: 'Admin', AGENT: 'Agent' } as const;
