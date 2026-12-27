'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { refetchLatest } from '@/lib/api/cache';
import { dropConversation, refetchLists } from '@/lib/api/conversations';
import { conversationsApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { contactName, firstName } from '@/lib/format';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { numberName } from '@/lib/number-name';
import { useInboxStore, type HandOver } from '@/lib/stores/inbox.store';

const close = (): void => useInboxStore.setState({ handOver: null });

/**
 * Asks before an agent gives a chat to a teammate, or releases one on a number they do not have: they
 * lose the chat and cannot take it back.
 */
export function HandOverDialog(): JSX.Element | null {
  const handOver = useInboxStore((s) => s.handOver);
  return handOver && <Confirm {...handOver} />;
}

/** The row of a chat in the list, or the one that is reached with Tab. */
export function rowToFocus(id: string): HTMLElement | undefined {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-conversation]')];
  return rows.find((r) => r.dataset.conversation === id) ?? rows.find((r) => r.tabIndex === 0);
}

/** The row next to a chat that is about to leave the list. */
export function rowBeside(id: string): HTMLElement | undefined {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-conversation]')];
  const at = rows.findIndex((r) => r.dataset.conversation === id);
  return at < 0 ? rowToFocus(id) : rows[at + 1] ?? rows[at - 1];
}

function Confirm({ conversation, to }: HandOver): JSX.Element {
  const qc = useQueryClient();
  const { id, contact } = conversation;
  const name = contactName(contact);
  const numbers = useNumbers().data;
  const number = numbers?.find((n) => n.id === conversation.whatsappNumberId);
  const unsent = [
    useInboxStore((s) => !!s.drafts[id]?.trim()) && 'message',
    useInboxStore((s) => !!s.noteDrafts[id]?.trim()) && 'team note',
    useInboxStore((s) => !!s.files[id]) && 'file',
  ].filter((what) => what !== false);
  const sending = useInboxStore((s) => s.outbox.some((m) => m.conversationId === id && !m.error));
  const focusNext = useRef<HTMLElement>(undefined);

  const give = useMutation({
    mutationFn: () => (to ? conversationsApi.assign(id, to.userId) : conversationsApi.unassign(id)),
    onMutate: () => useInboxStore.setState({ leaving: id }),
    onSuccess: () => {
      const inbox = useInboxStore.getState();
      focusNext.current = rowBeside(id);
      if (inbox.selectedConversationId === id) inbox.setSelected(null);
      inbox.setDraft(id, '');
      inbox.setNoteDraft(id, '');
      inbox.setFile(id, undefined);
      dropConversation(qc, id);
      toast.success(to ? `${to.name} now has the chat with ${name}` : `You released the chat with ${name}`);
    },
    onError: (err) => {
      focusNext.current = rowToFocus(id);
      toast.error(
        apiErrorMessage(err, `The chat was not ${to ? 'handed over' : 'released'}. Try again.`),
      );
      refetchLatest(qc, ['conversation', id]);
    },
    onSettled: () => {
      useInboxStore.setState({ leaving: null });
      close();
      refetchLists(qc);
    },
  });

  const description = to
    ? 'The chat leaves your list, and you cannot take it back yourself.'
    : `You see ${number ? numberName(number, numbers) : 'this number'} only because of chats given to you. If you release this one, you cannot take it back yourself.`;
  const advice =
    to && unsent.length === 0
      ? ` If ${firstName(to.name)} needs to know something, add a team note first.`
      : '';
  const action = to ? 'Hand over' : 'Release';
  const busy = to ? 'Handing over…' : 'Releasing…';
  return (
    <ConfirmDialog
      title={to ? `Hand the chat with ${name} to ${to.name}${to.hint ? ` (${to.hint})` : ''}?` : `Release the chat with ${name}?`}
      description={description + advice}
      warning={unsent.length > 0 && `Your unsent ${new Intl.ListFormat('en').format(unsent)} will be deleted.`}
      action={sending ? 'Sending your message…' : give.isPending ? busy : action}
      harmless
      pending={give.isPending || sending}
      returnFocus={(opener) => focusNext.current ?? opener ?? rowToFocus(id)}
      onConfirm={() => give.mutate()}
      onClose={close}
    />
  );
}
