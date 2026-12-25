'use client';

import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { membersApi } from '@/lib/api/endpoints';
import { contactName } from '@/lib/format';
import { useConversationActions } from '@/lib/hooks/use-conversation-actions';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { Conversation } from '@/types/api';
import { isManager, teammates } from './conversation-menu';
import { rowToFocus } from './hand-over-dialog';

const close = (): void => useInboxStore.setState({ choosing: null });

/** Choose who gets a chat, by name or email, in a team too large for a menu. */
export function PersonPicker(): JSX.Element | null {
  const conversation = useInboxStore((s) => s.choosing);
  return conversation && <Picker conversation={conversation} />;
}

function Picker({ conversation }: { conversation: Conversation }): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const { assign } = useConversationActions();
  const team = useQuery({ queryKey: ['members'], queryFn: membersApi.list });
  const [search, setSearch] = useState('');
  const [at, setAt] = useState(0);
  const listId = useId();
  const words = search.trim().toLowerCase();
  const people = teammates(team.data, user?.id ?? '').filter((p) =>
    `${p.name} ${p.email}`.toLowerCase().includes(words),
  );
  const active = Math.min(at, people.length - 1);

  function pick(person: { userId: string; name: string; hint?: string } | undefined): void {
    if (!person) return;
    close();
    const to = { userId: person.userId, name: person.name, hint: person.hint };
    if (isManager(user)) assign(conversation, to);
    else useInboxStore.setState({ handOver: { conversation, to } });
  }

  function onKeyDown(e: React.KeyboardEvent): void {
    if (e.nativeEvent.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Enter') pick(people[active]);
    else if (step && people.length > 0) {
      const next = (active + step + people.length) % people.length;
      setAt(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else return;
    e.preventDefault();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        className="max-w-sm"
        returnFocus={(opener) => opener ?? rowToFocus(conversation.id)}
      >
        <DialogHeader>
          <DialogTitle>{isManager(user) ? 'Assign to' : 'Hand over to'}</DialogTitle>
          <DialogDescription>The chat with {contactName(conversation.contact)}</DialogDescription>
        </DialogHeader>
        <div className="-mb-2 min-w-0">
          <input
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={people.length > 0 ? `${listId}-${active}` : undefined}
            aria-label="Name or email"
            placeholder="Name or email"
            autoComplete="off"
            className="h-9 w-full rounded-lg bg-[var(--fill)] px-3 text-sm max-[760px]:h-10 max-[760px]:text-base"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setAt(0);
            }}
            onKeyDown={onKeyDown}
          />
          <div className="thin-scroll mt-2 h-[264px] overflow-y-auto text-[13px]">
            <div id={listId} role="listbox" aria-label="People">
              {people.map((p, i) => (
                <div
                  key={p.userId}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className="menu-item !px-2.5 !py-1"
                  onPointerMove={() => setAt(i)}
                  onClick={() => pick(p)}
                >
                  <span className="min-w-0">
                    <span className="cut">{p.name}</span>
                    <span className="soft cut text-[11px]">{p.email}</span>
                  </span>
                </div>
              ))}
            </div>
            <p role="status" className={people.length > 0 ? 'sr-only' : 'soft px-2.5 py-1'}>
              {people.length > 0
                ? `${people.length} found`
                : team.data
                  ? 'Nobody with that name or email.'
                  : 'Loading your team…'}
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
