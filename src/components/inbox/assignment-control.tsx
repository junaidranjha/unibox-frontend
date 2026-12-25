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
import { AssigneeItems, canHandOver, isManager } from './conversation-menu';

/** One button for agents who can only claim or release; a menu for everyone who can choose a person. */
export function AssignmentControl({ conversation }: { conversation: Conversation }): JSX.Element | null {
  const { assignment } = conversation;
  const user = useAuthStore((s) => s.user);
  const { assign, release } = useConversationActions();
  if (!user) return null;

  if (!isManager(user) && assignment && assignment.userId !== user.id) return null;
  if (!canHandOver(user)) {
    const label = assignment ? 'Release' : 'Claim';
    return (
      <button
        type="button"
        className="pill"
        aria-label={`${label} this chat`}
        onClick={() =>
          assignment ? release(conversation) : assign(conversation, { userId: user.id, name: user.name })
        }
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
