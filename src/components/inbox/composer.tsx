'use client';

import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { Paperclip, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { refetchLatest } from '@/lib/api/cache';
import { conversationsApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { useInboxStore } from '@/lib/stores/inbox.store';

interface Props {
  conversationId: string;
  disabled?: boolean;
}

export function Composer({ conversationId, disabled }: Props): JSX.Element {
  const text = useInboxStore((s) => s.drafts[conversationId] ?? '');
  const setDraft = useInboxStore((s) => s.setDraft);
  const qc = useQueryClient();

  // Tracked per conversation and outside this component, so leaving a chat and coming back while
  // its message is still sending cannot send it twice.
  const mutationKey = ['send-message', conversationId];
  const sending = useIsMutating({ mutationKey }) > 0;

  const send = useMutation({
    mutationKey,
    // The target travels with the text: the open chat may change before this finishes.
    mutationFn: (v: { conversationId: string; text: string }) =>
      conversationsApi.send(v.conversationId, v.text),
    onSuccess: (_message, v) => {
      if (useInboxStore.getState().drafts[v.conversationId]?.trim() === v.text) {
        setDraft(v.conversationId, '');
      }
      refetchLatest(qc, ['messages', v.conversationId]);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not send')),
  });

  function submit(e: React.FormEvent): void {
    e.preventDefault();
    if (disabled || !text.trim() || qc.isMutating({ mutationKey }) > 0) return;
    send.mutate({ conversationId, text: text.trim() });
  }

  return (
    <form className="flex items-end gap-2 border-t bg-background p-3" onSubmit={submit}>
      <Button type="button" variant="ghost" size="icon" disabled title="Attachments coming soon">
        <Paperclip className="h-4 w-4" />
      </Button>
      <textarea
        value={text}
        onChange={(e) => setDraft(conversationId, e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submit(e);
          }
        }}
        disabled={disabled || sending}
        placeholder={disabled ? 'Conversation is resolved' : 'Type a message… (Enter to send)'}
        rows={1}
        className="flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
      />
      <Button type="submit" size="icon" disabled={disabled || sending || !text.trim()}>
        <Send className="h-4 w-4" />
      </Button>
    </form>
  );
}
