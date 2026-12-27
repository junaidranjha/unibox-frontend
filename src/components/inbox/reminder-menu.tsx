'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { contactName, firstName } from '@/lib/format';
import { useConversationActions } from '@/lib/hooks/use-conversation-actions';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useHasApproved } from '@/lib/hooks/use-approved';
import { useIsAlone, useReader } from '@/lib/hooks/use-number-problems';
import { canRemind, meanwhile, reminderTimes, replyLimit, toCome, whenShort, whenText } from '@/lib/reminder';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { Conversation } from '@/types/api';

interface Props {
  conversation: Conversation;
  /** From the menu of a row, called before it may leave the list. Returns where the keyboard goes. */
  onSet?: () => HTMLElement | undefined;
  onRemove?: () => HTMLElement | undefined;
}

/** A menu that begins with "Remind me". Choosing that shows the times in its place. */
export function WithReminder({ children, ...props }: Props & { children: React.ReactNode }): JSX.Element {
  const { conversation } = props;
  const viewerId = useAuthStore((s) => s.user?.id);
  const [isChoosing, setChoosing] = useState(false);
  if (isChoosing) return <ReminderTimes {...props} isInPlace />;
  const reminder = toCome(conversation);
  return (
    <>
      {canRemind(conversation, viewerId) && (
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault(); // the menu stays
            setChoosing(true);
          }}
        >
          <span className="flex-1">{reminder ? 'Change reminder…' : 'Remind me…'}</span>
          {reminder && <span className="soft digits">{whenShort(reminder.at, Date.now())}</span>}
        </DropdownMenuItem>
      )}
      {children}
    </>
  );
}

/** When the chat comes back. Times when WhatsApp no longer lets us answer stand apart. */
export function ReminderTimes({ conversation: c, onSet, onRemove, isInPlace }: Props & { isInPlace?: boolean }): JSX.Element {
  const { setReminder, removeReminder } = useConversationActions();
  const number = useNumbers().data?.find((n) => n.id === c.whatsappNumberId);
  const reader = useReader();
  const hasApproved = useHasApproved(number);
  const isAlone = useIsAlone();
  const [now] = useState(() => Date.now()); // the times must not change under the pointer
  const reminder = toCome(c);
  const limit = replyLimit(c, number, number && reader(number), hasApproved);
  const until = limit?.until ? new Date(limit.until) : null;
  const times = reminderTimes(now);

  // What had the keyboard is gone with the menu before.
  const first = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (isInPlace) first.current?.closest('[role="menu"]')?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
  }, [isInPlace]);

  // On a small window the end is cut, sometimes exactly between two times.
  const [hasMore, setMore] = useState(false);
  useLayoutEffect(() => {
    const menu = first.current?.closest('[role="menu"]');
    if (!menu) return;
    const look = (): void => setMore(menu.scrollHeight - menu.scrollTop - menu.clientHeight > 8);
    const sizes = new ResizeObserver(look);
    sizes.observe(menu);
    menu.addEventListener('scroll', look, { passive: true });
    return () => {
      sizes.disconnect();
      menu.removeEventListener('scroll', look);
    };
  }, []);

  const item = ({ label, at }: { label: string; at: Date }): JSX.Element => (
    <DropdownMenuItem
      key={label}
      checked={reminder ? new Date(reminder.at).getTime() === at.getTime() : undefined}
      onSelect={() => {
        onSet?.();
        setReminder(c, at.toISOString());
      }}
    >
      <span className="flex-1">{label}</span>
      <span className="soft digits">{whenShort(at.toISOString(), now)}</span>
    </DropdownMenuItem>
  );
  const after = until ? times.filter((t) => t.at > until) : [];
  return (
    <div ref={first} className="reminder-times" data-more={hasMore ? '' : undefined}>
      <DropdownMenuLabel>
        {reminder ? `Reminder ${whenText(reminder.at, now)}` : `Remind me about ${firstName(contactName(c.contact))}’s chat`}
        <span>{meanwhile(c, isAlone)}</span>
        {limit && !until && <span>{limit.text}</span>}
      </DropdownMenuLabel>
      {times.filter((t) => !after.includes(t)).map(item)}
      {after.length > 0 && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>
            After WhatsApp’s 24 hours to reply
            <span>
              They end {whenText(limit!.until!, now)}. {limit!.text}
            </span>
          </DropdownMenuLabel>
          {after.map(item)}
        </>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => useInboxStore.setState({ reminding: { conversation: c, onSet } })}>Pick a date and time…</DropdownMenuItem>
      {reminder && (
        <DropdownMenuItem
          onSelect={() => {
            onRemove?.();
            removeReminder(c);
          }}
        >
          Remove the reminder
        </DropdownMenuItem>
      )}
    </div>
  );
}
