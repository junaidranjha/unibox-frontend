import { differenceInCalendarDays, format, isSameYear } from 'date-fns';
import type { Contact, Conversation, WhatsAppNumber } from '@/types/api';
import { formatPhone } from './utils';

export function contactName(contact: Contact): string {
  return contact.name ?? contact.phoneBookName ?? contact.profileName ?? formatPhone(contact.waId);
}

export const isUnnamed = (contact: Contact): boolean =>
  !contact.name && !contact.phoneBookName && !contact.profileName;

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
  const text = c.lastMessagePreview || 'No messages yet';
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
