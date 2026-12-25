'use client';

import { useQuery } from '@tanstack/react-query';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { membersApi } from '@/lib/api/endpoints';
import { useConversationActions } from '@/lib/hooks/use-conversation-actions';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { Conversation, SessionUser } from '@/types/api';

export const isManager = (user: SessionUser | null): boolean =>
  user?.role === 'OWNER' || user?.role === 'ADMIN';

/** Who a chat can be assigned to. Managers may pick anyone; agents only themselves. */
export function AssigneeItems({
  conversation,
  verbose,
}: {
  conversation: Conversation;
  /** "Assign to Sara" instead of "Sara", where nothing else says what the menu does. */
  verbose?: boolean;
}): JSX.Element | null {
  const user = useAuthStore((s) => s.user);
  const manager = isManager(user);
  const members = useQuery({ queryKey: ['members'], queryFn: membersApi.list, enabled: manager });
  const { assign } = useConversationActions();
  if (!user) return null;

  const me = { userId: user.id, name: user.name };
  const current = conversation.assignment;

  if (!manager) {
    return current ? (
      <DropdownMenuItem onSelect={() => assign(conversation, null)}>Release this chat</DropdownMenuItem>
    ) : (
      <DropdownMenuItem onSelect={() => assign(conversation, me)}>Claim this chat</DropdownMenuItem>
    );
  }

  const others = (members.data ?? []).filter((m) => m.userId !== user.id);
  // Someone who left the team can still hold a chat until it is given to somebody else.
  const former =
    current && members.data && !members.data.some((m) => m.userId === current.userId)
      ? [{ userId: current.userId, name: current.userName }]
      : [];
  return (
    <>
      {[me, ...others, ...former].map(({ userId, name }) => {
        const label = userId === user.id ? (verbose ? 'you' : 'You') : name;
        return (
          <DropdownMenuItem
            key={userId}
            checked={current?.userId === userId}
            onSelect={() => assign(conversation, { userId, name })}
          >
            <span className="cut">{verbose ? `Assign to ${label}` : label}</span>
          </DropdownMenuItem>
        );
      })}
      <DropdownMenuSeparator />
      <DropdownMenuItem checked={!current} onSelect={() => assign(conversation, null)}>
        Unassigned
      </DropdownMenuItem>
    </>
  );
}

/** The menu of a chat in the list, opened by right-click or the keyboard's menu key. */
export function ConversationMenu({
  conversation,
  at,
  onClose,
}: {
  conversation: Conversation;
  at: { x: number; y: number };
  onClose: () => void;
}): JSX.Element {
  const { setStatus } = useConversationActions();
  const resolved = conversation.status === 'RESOLVED';
  return (
    <DropdownMenu open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuTrigger asChild>
        <span className="fixed h-0 w-0" style={{ left: at.x, top: at.y }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={0}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          document
            .querySelector<HTMLElement>(`[data-conversation="${CSS.escape(conversation.id)}"]`)
            ?.focus();
        }}
      >
        <AssigneeItems conversation={conversation} verbose />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setStatus(conversation, resolved ? 'OPEN' : 'RESOLVED')}>
          {resolved ? 'Reopen chat' : 'Resolve chat'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
