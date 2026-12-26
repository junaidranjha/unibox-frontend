'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Problem } from '@/components/ui/problem';
import { refetchLatest } from '@/lib/api/cache';
import { numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { isSameName } from '@/lib/forms';
import { useNumberName, useNumbers } from '@/lib/hooks/use-inbox-data';
import { useSubmitOnce } from '@/lib/hooks/use-submit-once';
import { nameToType } from '@/lib/number-name';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { formatPhone } from '@/lib/utils';
import type { Conversation, WhatsAppNumber } from '@/types/api';

interface Props {
  number: WhatsAppNumber;
  onClose: () => void;
}

export function RemoveNumberDialog({ number, onClose }: Props): JSX.Element {
  const qc = useQueryClient();
  const [typed, setTyped] = useState('');
  const name = useNumberName(number);
  const phrase = nameToType(number, useNumbers().data);
  const confirmed = isSameName(typed, phrase);

  const remove = useMutation({
    mutationFn: () => numbersApi.remove(number.id),
    onSuccess: () => {
      const inbox = useInboxStore.getState();
      if (inbox.numberFilter === number.id) inbox.setNumberFilter(null);
      const open = qc.getQueryData<Conversation>(['conversation', inbox.selectedConversationId]);
      if (open?.whatsappNumberId === number.id) inbox.setSelected(null);

      refetchLatest(qc, ['whatsapp-numbers']);
      refetchLatest(qc, ['conversations']);
      toast.success('Number deleted');
      onClose();
    },
  });

  const submit = useSubmitOnce(remove);

  return (
    <Dialog open onOpenChange={(o) => !o && !remove.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {name}?</DialogTitle>
          <DialogDescription>
            This permanently deletes {name}
            {number.displayPhone && (
              <>
                {' '}
                <span className="digits whitespace-nowrap">({formatPhone(number.displayPhone)})</span>
              </>
            )}{' '}
            with every chat, message and file on
            it, for your whole team. Customers who only wrote to this number are deleted too. It cannot be
            undone.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (confirmed) submit();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="confirm-name" className="block leading-snug">
              Type <strong>{phrase}</strong> to confirm
            </Label>
            <Input
              id="confirm-name"
              autoComplete="off"
              readOnly={remove.isPending}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
          {remove.error && <Problem>{apiErrorMessage(remove.error, 'The number was not deleted. Try again.')}</Problem>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={remove.isPending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={!confirmed} busy={remove.isPending}>
              {remove.isPending ? 'Deleting…' : 'Delete number and chats'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
