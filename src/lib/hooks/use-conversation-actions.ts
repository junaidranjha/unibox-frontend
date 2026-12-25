'use client';

import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { refetchLatest } from '@/lib/api/cache';
import { patchConversation, refetchLists } from '@/lib/api/conversations';
import { conversationsApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { contactName, firstName } from '@/lib/format';
import { useAuthStore } from '@/lib/stores/auth.store';
import { offerUndo } from '@/lib/undo';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { Conversation, ConversationStatus, WhatsAppNumber } from '@/types/api';

export interface Assignee {
  userId: string;
  name: string;
}

/** Resolve, reopen and assign: shown at once, sent in the background, and undoable. */
export function useConversationActions(): {
  setStatus: (conversation: Conversation, status: ConversationStatus) => void;
  assign: (conversation: Conversation, to: Assignee | null) => void;
  /** An agent gives up their own chat. Asks first if they could not take it back. */
  release: (conversation: Conversation) => void;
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

  const saveStatus = (
    id: string,
    status: ConversationStatus,
    before: Partial<Conversation>,
  ): Promise<boolean> =>
    apply(
      id,
      status === 'RESOLVED' ? { status, waitingSince: null } : { status },
      before,
      () => conversationsApi.updateStatus(id, status),
      'Could not change this chat. Try again.',
    );

  const saveAssignee = (
    id: string,
    to: Assignee | null,
    before: Conversation['assignment'],
  ): Promise<boolean> =>
    apply(
      id,
      {
        assignment: to && {
          userId: to.userId,
          userName: to.name,
          assignedAt: new Date().toISOString(),
        },
      },
      { assignment: before },
      // Assigning without a user means "choose someone" to the server, so removing is its own call.
      () => (to ? conversationsApi.assign(id, to.userId) : conversationsApi.unassign(id)),
      'Could not assign this chat. Try again.',
    );

  function assign(conversation: Conversation, to: Assignee | null): void {
    const { id, assignment, contact } = conversation;
    if ((assignment?.userId ?? null) === (to?.userId ?? null)) return;
    const before = assignment ? { userId: assignment.userId, name: assignment.userName } : null;
    const name = contactName(contact);
    void saveAssignee(id, to, assignment).then((saved) => {
      if (!saved) return;
      offerUndo(
        id,
        to
          ? `Assigned ${name} to ${to.userId === me ? 'you' : firstName(to.name)}`
          : `${name} is now unassigned`,
        () =>
          void saveAssignee(
            id,
            before,
            to && { userId: to.userId, userName: to.name, assignedAt: new Date().toISOString() },
          ),
      );
    });
  }

  return {
    assign,
    release: (conversation) => {
      const numbers = qc.getQueryData<WhatsAppNumber[]>(['whatsapp-numbers']);
      const number = numbers?.find((n) => n.id === conversation.whatsappNumberId);
      if (me && number?.assignedUserIds.includes(me)) assign(conversation, null);
      else useInboxStore.setState({ handOver: { conversation, to: null } });
    },
    setStatus: (conversation, status) => {
      const { id, status: before, waitingSince, contact } = conversation;
      void saveStatus(id, status, { status: before, waitingSince }).then((saved) => {
        if (!saved) return;
        offerUndo(id, `${status === 'RESOLVED' ? 'Resolved' : 'Reopened'} ${contactName(contact)}`, () =>
          void saveStatus(id, before, { status, waitingSince: null }),
        );
      });
    },
  };
}
