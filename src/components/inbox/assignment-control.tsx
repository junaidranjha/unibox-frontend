'use client';

import { ChevronDown, UserPlus, Users } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useConversationActions } from '@/lib/hooks/use-conversation-actions';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { Conversation } from '@/types/api';
import { AssigneeItems, isManager } from './conversation-menu';

/** Managers may pick anyone; agents may only claim an unassigned chat or release their own. */
export function AssignmentControl({ conversation }: { conversation: Conversation }): JSX.Element | null {
  const { assignment } = conversation;
  const user = useAuthStore((s) => s.user);
  const { assign } = useConversationActions();
  if (!user) return null;

  if (!isManager(user)) {
    if (assignment && assignment.userId !== user.id) return null;
    const label = assignment ? 'Release' : 'Claim';
    return (
      <button
        type="button"
        className="pill"
        aria-label={`${label} this chat`}
        onClick={() => assign(conversation, assignment ? null : { userId: user.id, name: user.name })}
      >
        {assignment ? <Users /> : <UserPlus />}
        <span className="phone-hidden">{label}</span>
      </button>
    );
  }

  const holder = assignment && (assignment.userId === user.id ? 'You' : assignment.userName);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="pill" aria-label={holder ? `Assigned to ${holder}` : 'Assign this chat'}>
          {holder ? <Users /> : <UserPlus />}
          <span className="cut phone-hidden max-w-[130px]">{holder ?? 'Assign'}</span>
          <ChevronDown className="phone-hidden" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <AssigneeItems conversation={conversation} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
