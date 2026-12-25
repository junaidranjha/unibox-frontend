'use client';

import { PersonAvatar } from '@/components/ui/person-avatar';
import type { Mentionable } from '@/types/api';

/** The "@name" being typed just before the cursor, if any. */
export function mentionQuery(beforeCursor: string): string | null {
  return /(?:^|\s)@([\p{L}\p{N}][\p{L}\p{N} .'-]{0,30}|)$/u.exec(beforeCursor)?.[1] ?? null;
}

export function matchPeople(people: Mentionable[], query: string): Mentionable[] {
  const q = query.toLowerCase();
  return people
    .filter((p) => {
      const name = p.name.toLowerCase();
      return name.startsWith(q) || name.split(/\s+/).some((word) => word.startsWith(q));
    })
    .slice(0, 6);
}

/** Every "@name" in a note. Nobody matches when `people` is empty. */
export function findMentions(
  text: string,
  people: Mentionable[],
): { start: number; end: number; people: Mentionable[] }[] {
  const startsWith = (rest: string, name: string): boolean =>
    rest.toLowerCase().startsWith(name.toLowerCase()) && !/^[\p{L}\p{N}]/u.test(rest.slice(name.length));
  const byLength = [...people].sort((a, b) => b.name.length - a.name.length); // "Sara Malik" before "Sara"

  // Not after a letter or digit: that is an email address.
  return [...text.matchAll(/(^|[^\p{L}\p{N}])@(?=[\p{L}\p{N}])/gu)].map((found) => {
    const start = found.index + found[1]!.length;
    const rest = text.slice(start + 1);
    const full = byLength.find((p) => startsWith(rest, p.name));
    if (full) {
      const same = people.filter((p) => p.name.toLowerCase() === full.name.toLowerCase());
      return { start, end: start + 1 + full.name.length, people: same };
    }
    // "@Sara" is enough when there is only one Sara.
    const word = /^[\p{L}\p{N}'’-]+/u.exec(rest)![0];
    const called = people.filter((p) => p.name.split(/\s+/)[0]!.toLowerCase() === word.toLowerCase());
    return { start, end: start + 1 + word.length, people: called.length === 1 ? called : [] };
  });
}

export const MENTION_LIST_ID = 'mention-list';
export const mentionOptionId = (userId: string): string => `mention-${userId}`;

export function MentionList({
  people,
  active,
  onPick,
}: {
  people: Mentionable[];
  active: number;
  onPick: (person: Mentionable) => void;
}): JSX.Element {
  return (
    <div id={MENTION_LIST_ID} role="listbox" aria-label="Mention a teammate" className="menu mention-list thin-scroll">
      {people.map((p, i) => (
        <div
          key={p.userId}
          id={mentionOptionId(p.userId)}
          role="option"
          aria-selected={i === active}
          className="menu-item"
          // Before the text field loses focus.
          onPointerDown={(e) => {
            e.preventDefault();
            onPick(p);
          }}
        >
          <PersonAvatar name={p.name} size="xs" />
          <span className="cut">{p.name}</span>
        </div>
      ))}
    </div>
  );
}
