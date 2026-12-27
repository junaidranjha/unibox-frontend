'use client';

import { useQuery } from '@tanstack/react-query';
import { Ellipsis } from 'lucide-react';
import { useRef } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { membersApi } from '@/lib/api/endpoints';
import { useConversationActions } from '@/lib/hooks/use-conversation-actions';
import { useMedia } from '@/lib/hooks/use-media';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { ONE_COLUMN, useUiStore } from '@/lib/stores/ui.store';
import { staysListed, toCome, whenText } from '@/lib/reminder';
import { isColleaguesMark, looksUnread, markWords } from '@/lib/unread';
import type { Conversation, Member, SessionUser } from '@/types/api';
import { rowBeside, rowToFocus } from './hand-over-dialog';
import { WithReminder } from './reminder-menu';

export const isManager = (user: SessionUser | null): boolean =>
  user?.role === 'OWNER' || user?.role === 'ADMIN';

/** Agents need permission, given on the Team page, to pass a chat on. */
export const canHandOver = (user: SessionUser | null): boolean =>
  isManager(user) || !!user?.canHandOver;

/** A longer list of people is searched in a dialog instead (see PersonPicker). */
const MENU_LIMIT = 8;

/** Everyone but this person, from A to Z. `hint` tells people with the same name apart. */
export function teammates(
  members: Member[] | undefined,
  userId: string,
): { userId: string; name: string; email: string; hint?: string }[] {
  const all = members ?? [];
  return all
    .filter((m) => m.userId !== userId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ userId: id, name, email }) => ({
      userId: id,
      name,
      email,
      hint: all.some((m) => m.userId !== id && m.name === name) ? email : undefined,
    }));
}

const PersonName = ({ name, hint }: { name: string; hint?: string }): JSX.Element => (
  <span className="cut">
    {name}
    {hint && <span className="soft"> {hint}</span>}
  </span>
);

/**
 * Who a chat can be assigned to. Managers may pick anyone. Agents claim or release, and with
 * permission hand over a chat they can see.
 */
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
  const allowed = canHandOver(user);
  const team = useQuery({ queryKey: ['members'], queryFn: membersApi.list, enabled: allowed });
  const { assign, release } = useConversationActions();
  if (!user) return null;

  const me = { userId: user.id, name: user.name };
  const current = conversation.assignment;
  const others = teammates(team.data, user.id);
  const large = others.length > MENU_LIMIT;
  const choose = (): void => useInboxStore.setState({ choosing: conversation });
  const problem = team.isError ? (
    <DropdownMenuItem
      onSelect={(e) => {
        e.preventDefault(); // keep the menu open to show them
        void team.refetch();
      }}
    >
      Your team did not load. Try again
    </DropdownMenuItem>
  ) : (
    <DropdownMenuItem disabled>Loading your team…</DropdownMenuItem>
  );

  if (!manager) {
    return (
      <>
        {current ? (
          <DropdownMenuItem onSelect={() => release(conversation)}>Release this chat</DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => assign(conversation, me)}>Claim this chat</DropdownMenuItem>
        )}
        {allowed && large && (
          <DropdownMenuItem onSelect={choose}>Hand over to a teammate…</DropdownMenuItem>
        )}
        {allowed && !large && !(team.data && others.length === 0) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Hand over to</DropdownMenuLabel>
            {!team.data && problem}
            {others.map(({ userId, name, hint }) => (
              <DropdownMenuItem
                key={userId}
                onSelect={() =>
                  useInboxStore.setState({ handOver: { conversation, to: { userId, name, hint } } })
                }
              >
                <PersonName name={name} hint={hint} />
              </DropdownMenuItem>
            ))}
          </>
        )}
      </>
    );
  }

  // Someone who left the team can still hold a chat until it is given to somebody else.
  const holder =
    current && current.userId !== user.id && (large || !others.some((m) => m.userId === current.userId))
      ? [{ userId: current.userId, name: current.userName, hint: undefined }]
      : [];
  const listed = [{ ...me, hint: undefined }, ...(large ? [] : others), ...holder];
  return (
    <>
      {listed.map(({ userId, name, hint }) => {
        const label = userId === user.id ? (verbose ? 'you' : 'You') : name;
        return (
          <DropdownMenuItem
            key={userId}
            checked={current?.userId === userId}
            onSelect={() => assign(conversation, { userId, name })}
          >
            <PersonName name={verbose ? `Assign to ${label}` : label} hint={hint} />
          </DropdownMenuItem>
        );
      })}
      {!team.data && problem}
      {large && (
        <DropdownMenuItem onSelect={choose}>
          {verbose ? 'Assign to someone else…' : 'Someone else…'}
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem checked={!current} onSelect={() => assign(conversation, null)}>
        Unassigned
      </DropdownMenuItem>
    </>
  );
}

function UnreadItem({ conversation }: { conversation: Conversation }): JSX.Element {
  const viewerId = useAuthStore((s) => s.user?.id);
  const { markRead, markUnread } = useConversationActions();
  if (isColleaguesMark(conversation, viewerId)) {
    return <DropdownMenuItem disabled>{markWords(conversation, viewerId)}</DropdownMenuItem>;
  }
  return looksUnread(conversation) ? (
    <DropdownMenuItem onSelect={() => markRead(conversation)}>Mark as read</DropdownMenuItem>
  ) : (
    <DropdownMenuItem onSelect={() => markUnread(conversation)}>Mark as unread</DropdownMenuItem>
  );
}

/** "…" above an open chat. On a phone it also opens the details, which have their own button elsewhere. */
export function OpenChatMenu({ conversation }: { conversation: Conversation }): JSX.Element {
  const isPhone = useMedia(ONE_COLUMN);
  const toggle = useUiStore((s) => s.toggle);
  const reminder = toCome(conversation);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={reminder ? `More. Reminder ${whenText(reminder.at, Date.now())}` : 'More'}
          data-toggles={isPhone ? 'details' : undefined}
        >
          <Ellipsis className="h-4 w-4" />
          {reminder && <span className="set-dot" />}
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <WithReminder conversation={conversation}>
          <UnreadItem conversation={conversation} />
          {isPhone && <DropdownMenuItem onSelect={() => toggle('details')}>Customer details</DropdownMenuItem>}
        </WithReminder>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The menu of a chat in the list, opened by right-click, press and hold, or the keyboard's menu key. */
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
  const { scope, search } = useInboxStore();
  const resolved = conversation.status === 'RESOLVED';
  // The row next to it, when this one leaves the list.
  const next = useRef<HTMLElement>(undefined);
  const leaveIf = (leaves: boolean) => () => (next.current = leaves ? rowBeside(conversation.id) : undefined);
  const isLater = scope === 'reminders';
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
          (next.current ?? rowToFocus(conversation.id))?.focus();
        }}
      >
        <WithReminder
          conversation={conversation}
          onSet={leaveIf(!isLater && !search && !staysListed(conversation))}
          onRemove={leaveIf(isLater)}
        >
          <UnreadItem conversation={conversation} />
          <DropdownMenuItem onSelect={() => setStatus(conversation, resolved ? 'OPEN' : 'RESOLVED')}>
            {resolved ? 'Reopen chat' : 'Resolve chat'}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <AssigneeItems conversation={conversation} verbose />
        </WithReminder>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
