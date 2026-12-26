import type { Conversation } from '@/types/api';
import { firstName } from './format';

/** Chats marked as unread by a person. The mark is apart from `unreadCount`, which counts messages. */

type Unread = Pick<Conversation, 'unreadCount' | 'unreadMark'>;

export const looksUnread = (c: Unread): boolean => c.unreadCount > 0 || !!c.unreadMark;

/** The mark of a colleague, which only they clear by opening the chat. */
export const isColleaguesMark = ({ unreadMark: m }: Unread, viewerId: string | undefined): boolean =>
  !!m?.userId && m.userId !== viewerId;

export function markWords({ unreadMark: m }: Unread, viewerId: string | undefined): string {
  if (!m?.userId) return 'Marked as unread'; // its owner is gone
  return `Marked as unread by ${m.userId === viewerId ? 'you' : firstName(m.userName ?? '')}`;
}
