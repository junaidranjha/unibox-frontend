'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { membersApi, numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage, loadProblem } from '@/lib/api/errors';
import { useNumberName } from '@/lib/hooks/use-inbox-data';
import type { WhatsAppNumber } from '@/types/api';

interface Props {
  number: WhatsAppNumber;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AssignUsersDialog({ number, open, onOpenChange }: Props): JSX.Element {
  const qc = useQueryClient();
  const name = useNumberName(number);
  const members = useQuery({ queryKey: ['members'], queryFn: membersApi.list });
  // What was ticked when this opened. A live update must not undo choices that are not saved yet.
  const [selected, setSelected] = useState(() => new Set(number.assignedUserIds));
  const agents = members.data?.filter((m) => m.role === 'AGENT');

  const save = useMutation({
    mutationFn: () => {
      // Someone who left the team can still be on the old list, and would be refused.
      const known = new Set(members.data?.map((m) => m.userId));
      return numbersApi.assignUsers(number.id, [...selected].filter((id) => known.has(id)));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
      toast.success('Saved');
      onOpenChange(false);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'That was not saved. Try again.')),
  });

  function choose(userId: string, on: boolean): void {
    const next = new Set(selected);
    if (on) next.add(userId);
    else next.delete(userId);
    setSelected(next);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Which agents can use {name}?</DialogTitle>
          <DialogDescription>They can read and answer its chats. Owners and admins always can.</DialogDescription>
        </DialogHeader>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {members.isPending && <p className="soft p-2 text-sm">Loading…</p>}
          {members.isError && !members.data && (
            <div className="flex items-center gap-3 p-2 text-sm" role="alert">
              <span className="flex-1">Your team did not load. {loadProblem(members.error)}</span>
              <Button variant="outline" onClick={() => void members.refetch()}>
                Try again
              </Button>
            </div>
          )}
          {agents?.length === 0 && (
            <p className="soft p-2 text-sm">You have no agents yet. Invite them on the Team page.</p>
          )}
          {agents?.map((m) => (
            <label
              key={m.userId}
              className="flex cursor-pointer items-center gap-3 rounded-md p-2 hover:bg-accent"
            >
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={selected.has(m.userId)}
                onChange={(e) => choose(m.userId, e.target.checked)}
              />
              <span className="min-w-0 flex-1">
                <span className="cut text-sm font-medium">{m.name}</span>
                <span className="cut text-xs text-muted-foreground">{m.email}</span>
              </span>
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} disabled={!agents} busy={save.isPending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
