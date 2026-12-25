'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { refetchLatest } from '@/lib/api/cache';
import { conversationsApi, membersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { Conversation } from '@/types/api';

/** Managers may pick anyone; agents may only claim an unassigned chat or release their own. */
export function AssignmentControl({ conversation }: { conversation: Conversation }): JSX.Element | null {
  const { id: conversationId, assignment } = conversation;
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canManage = user?.role === 'OWNER' || user?.role === 'ADMIN';
  const members = useQuery({ queryKey: ['members'], queryFn: membersApi.list, enabled: canManage });

  const change = useMutation({
    // Assigning without a user means "auto-assign" to the server, so removing is its own call.
    mutationFn: (userId: string | null) =>
      userId ? conversationsApi.assign(conversationId, userId) : conversationsApi.unassign(conversationId),
    onSuccess: () => toast.success('Assignment updated'),
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not change the assignment')),
    // After a failure too: someone else may have changed it first.
    onSettled: () => {
      refetchLatest(qc, ['conversation', conversationId]);
      refetchLatest(qc, ['conversations']);
    },
  });

  if (!user) return null;

  if (!canManage) {
    if (assignment && assignment.userId !== user.id) return null;
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={change.isPending}
        onClick={() => change.mutate(assignment ? null : user.id)}
      >
        {assignment ? 'Release' : 'Claim'}
      </Button>
    );
  }

  const assigneeListed = !assignment || members.data?.some((m) => m.userId === assignment.userId);
  return (
    <select
      aria-label="Assigned to"
      className="h-8 rounded-md border bg-background px-2 text-xs"
      value={assignment?.userId ?? ''}
      disabled={change.isPending}
      onChange={(e) => change.mutate(e.target.value || null)}
    >
      <option value="">Unassigned</option>
      {assignment && !assigneeListed && (
        <option value={assignment.userId}>{assignment.userName}</option>
      )}
      {members.data?.map((m) => (
        <option key={m.userId} value={m.userId}>
          {m.name}
        </option>
      ))}
    </select>
  );
}
