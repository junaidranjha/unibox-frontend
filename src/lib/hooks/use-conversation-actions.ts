'use client';

import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { rowToFocus } from '@/components/inbox/hand-over-dialog';
import { refetchLatest } from '@/lib/api/cache';
import { patchConversation, refetchLists } from '@/lib/api/conversations';
import { conversationsApi, membersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { contactName, firstName } from '@/lib/format';
import { useAuthStore } from '@/lib/stores/auth.store';
import { isPutAside, staysListed, toCome, whenText } from '@/lib/reminder';
import { offerUndo } from '@/lib/undo';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { Conversation, ConversationCounts, ConversationStatus, Reminder, WhatsAppNumber } from '@/types/api';

export interface Assignee {
  userId: string;
  name: string;
}

const isNowhere = (): boolean => !document.activeElement || document.activeElement === document.body;

/** Resolve, reopen, assign, mark as unread and remind: shown at once, sent in the background, and undoable. */
export function useConversationActions(): {
  setStatus: (conversation: Conversation, status: ConversationStatus) => void;
  /** For the whole team. An open chat closes, because opening it is what clears the mark. */
  markUnread: (conversation: Conversation) => void;
  markRead: (conversation: Conversation) => void;
  assign: (conversation: Conversation, to: Assignee | null) => void;
  /** An agent gives up their own chat. Asks first if they could not take it back. */
  release: (conversation: Conversation) => void;
  /** A chat that nobody has becomes theirs. */
  setReminder: (conversation: Conversation, at: string) => void;
  removeReminder: (conversation: Conversation) => void;
} {
  const qc = useQueryClient();
  const me = useAuthStore((s) => s.user?.id);

  async function apply(
    id: string,
    shown: Partial<Conversation>,
    before: Partial<Conversation>,
    request: () => Promise<Conversation>,
    failed: string,
  ): Promise<boolean> {
    patchConversation(qc, id, shown);
    try {
      patchConversation(qc, id, await request());
      return true;
    } catch (err) {
      // Without a connection nothing else would correct what is on screen.
      patchConversation(qc, id, before);
      toast.error(apiErrorMessage(err, failed));
      return false;
    } finally {
      // After a failure too: someone else may have changed it first.
      refetchLatest(qc, ['conversation', id]);
      refetchLists(qc);
    }
  }

  const putReminder = (id: string, reminder: Reminder, before: Partial<Conversation>, taken: Partial<Conversation> = {}): Promise<boolean> =>
    apply(
      id,
      { reminder, ...taken },
      before,
      () => conversationsApi.setReminder(id, { at: reminder.at, userId: reminder.userId === me ? undefined : reminder.userId }),
      'The reminder was not set. Try again.',
    );

  const dropReminder = async (id: string, before: Partial<Conversation>): Promise<boolean> => {
    const isDropped = await apply(id, { reminder: null }, before, () => conversationsApi.removeReminder(id), 'The reminder was not removed. Try again.');
    refetchLatest(qc, ['events', id]); // the chat asked for them before this was saved
    return isDropped;
  };

  /** After an undo. Its time can be over by then. */
  const restoreReminder = (id: string, reminder: Reminder | null | undefined): void => {
    if (reminder && new Date(reminder.at).getTime() > Date.now()) void putReminder(id, reminder, { reminder: null });
  };

  const isRemoved = (reminder: Reminder | null | undefined): string =>
    reminder ? `. ${reminder.userId === me ? 'Your' : `${firstName(reminder.userName)}’s`} reminder is removed.` : '';

  const saveStatus = (
    id: string,
    status: ConversationStatus,
    before: Partial<Conversation>,
  ): Promise<boolean> =>
    apply(
      id,
      status === 'RESOLVED' ? { status, waitingSince: null, reminder: null } : { status },
      before,
      () => conversationsApi.updateStatus(id, status),
      'Could not change this chat. Try again.',
    );

  const saveAssignee = (
    id: string,
    to: Assignee | null,
    before: Pick<Conversation, 'assignment' | 'reminder'>,
  ): Promise<boolean> =>
    apply(
      id,
      {
        assignment: to && {
          userId: to.userId,
          userName: to.name,
          assignedAt: new Date().toISOString(),
        },
        reminder: null, // it belonged to whoever had the chat
      },
      before,
      // Assigning without a user means "choose someone" to the server, so removing is its own call.
      () => (to ? conversationsApi.assign(id, to.userId) : conversationsApi.unassign(id)),
      'Could not assign this chat. Try again.',
    );

  function assign(conversation: Conversation, to: Assignee | null): void {
    const { id, assignment, contact, reminder } = conversation;
    const coming = toCome(conversation);
    if ((assignment?.userId ?? null) === (to?.userId ?? null)) return;
    const before = assignment ? { userId: assignment.userId, name: assignment.userName } : null;
    const name = contactName(contact);
    void saveAssignee(id, to, { assignment, reminder }).then((saved) => {
      if (!saved) return;
      offerUndo(
        id,
        to
          ? `Assigned ${name} to ${to.userId === me ? 'you' : firstName(to.name)}${isRemoved(coming)}`
          : `${name} is now unassigned${isRemoved(coming)}`,
        () =>
          void saveAssignee(
            id,
            before,
            { assignment: to && { userId: to.userId, userName: to.name, assignedAt: new Date().toISOString() }, reminder: null },
          ).then((undone) => undone && restoreReminder(id, coming)),
      );
    });
  }

  function setReminder(conversation: Conversation, at: string): void {
    const { id, assignment, contact } = conversation;
    const user = useAuthStore.getState().user;
    if (!user) return;
    const mine = { userId: user.id, userName: user.name };
    const now = new Date().toISOString();
    const earlier = toCome(conversation);
    const alone = isAlone();
    const reminder = { ...mine, at, setAt: now, returnedAt: null };
    const taken = { assignment: assignment ?? { ...mine, assignedAt: now } };
    void putReminder(id, reminder, { assignment, reminder: conversation.reminder }, taken).then(async (saved) => {
      if (!saved) return;
      const took = !assignment && !(await alone) ? ' The chat is yours now.' : '';
      offerUndo(
        id,
        `Reminder set: ${contactName(contact)}, ${whenText(at, Date.now())}.${took} ${staysListed(conversation) ? 'It stays in the lists.' : 'It is under “Reminders”.'}`,
        () => {
          if (!assignment) void saveAssignee(id, null, { ...taken, reminder }); // the reminder goes with it
          else if (earlier) void putReminder(id, earlier, { reminder });
          else void dropReminder(id, { reminder });
        },
      );
    });
  }

  function removeReminder(conversation: Conversation): void {
    const { id, contact, reminder } = conversation;
    void dropReminder(id, { reminder }).then((saved) => {
      if (!saved) return;
      const name = contactName(contact);
      const whose = reminder && reminder.userId !== me ? `${firstName(reminder.userName)}’s reminder` : 'Reminder';
      offerUndo(id, staysListed(conversation) ? `${whose} for ${name} removed` : `${whose} removed. ${name} is back in the list`, () => restoreReminder(id, reminder));
    });
  }

  /** False after a failure. Then the chat shows what it did before. */
  async function saveUnread(
    id: string,
    body: { marked: boolean; count?: number },
    shown: Partial<Conversation>,
    before: Partial<Conversation>,
  ): Promise<boolean> {
    patchConversation(qc, id, shown);
    try {
      patchConversation(qc, id, await conversationsApi.updateUnread(id, body));
      return true;
    } catch {
      patchConversation(qc, id, before);
      return false;
    } finally {
      refetchLists(qc);
    }
  }

  const sayUndone = (undone: boolean): void => {
    if (!undone) toast.error('Could not undo this.');
  };

  /** Nobody else is in the team. Agents always have an owner beside them. */
  const isAlone = async (): Promise<boolean> =>
    useAuthStore.getState().user?.role !== 'AGENT' &&
    (await qc.ensureQueryData({ queryKey: ['members'], queryFn: membersApi.list }).catch(() => []))?.length === 1;

  function markUnread(conversation: Conversation): void {
    const { id, unreadMark } = conversation;
    const wasOpen = useInboxStore.getState().selectedConversationId === id;
    if (wasOpen) useInboxStore.getState().setSelected(null);
    // The button that did this is gone with the chat.
    setTimeout(() => isNowhere() && rowToFocus(id)?.focus(), 60);
    const mine = { unreadMark: { userId: me } };
    const alone = isAlone();
    const isAway = isPutAside(conversation, qc.getQueryData<ConversationCounts>(['conversation-counts'])?.mentions);
    void saveUnread(id, { marked: true }, mine, { unreadMark }).then(async (saved) => {
      if (saved) {
        const where = isAway ? ' It is under “Reminders”.' : '';
        offerUndo(id, `Marked as unread${where || (await alone) ? '' : ' for your team'}.${where}`, () => {
          void saveUnread(id, { marked: false }, { unreadMark: null }, mine).then(sayUndone);
          if (wasOpen) useInboxStore.getState().setSelected(id);
        });
        return;
      }
      // Whoever went on, or is writing somewhere, stays where they are.
      const isStill = isNowhere() || document.activeElement === rowToFocus(id);
      if (wasOpen && isStill && !useInboxStore.getState().selectedConversationId) useInboxStore.getState().setSelected(id);
      toast.error('Could not mark it as unread. Try again.', {
        action: { label: 'Try again', onClick: () => markUnread(conversation) },
      });
    });
  }

  function markRead(conversation: Conversation): void {
    const { id, unreadCount, unreadMark } = conversation;
    const read = { unreadCount: 0, unreadMark: null };
    const before = { unreadCount, unreadMark };
    void saveUnread(id, { marked: false, count: 0 }, read, before).then((saved) => {
      if (saved) {
        offerUndo(id, 'Marked as read', () => {
          const body = { marked: !!unreadMark, count: unreadCount || undefined };
          void saveUnread(id, body, before, read).then(sayUndone);
        });
        return;
      }
      toast.error('Could not mark it as read. Try again.', {
        action: { label: 'Try again', onClick: () => markRead(conversation) },
      });
    });
  }

  return {
    assign,
    setReminder,
    removeReminder,
    markUnread,
    markRead,
    release: (conversation) => {
      const numbers = qc.getQueryData<WhatsAppNumber[]>(['whatsapp-numbers']);
      const number = numbers?.find((n) => n.id === conversation.whatsappNumberId);
      if (me && number?.assignedUserIds.includes(me)) assign(conversation, null);
      else useInboxStore.setState({ handOver: { conversation, to: null } });
    },
    setStatus: (conversation, status) => {
      const { id, status: before, waitingSince, contact, reminder } = conversation;
      const coming = toCome(conversation);
      void saveStatus(id, status, { status: before, waitingSince, reminder }).then((saved) => {
        if (!saved) return;
        offerUndo(id, `${status === 'RESOLVED' ? 'Resolved' : 'Reopened'} ${contactName(contact)}${isRemoved(coming)}`, () =>
          void saveStatus(id, before, { status, waitingSince: null, reminder: null }).then((undone) => undone && restoreReminder(id, coming)),
        );
      });
    },
  };
}
