'use client';

import * as PopoverPrimitive from '@radix-ui/react-popover';
import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { NumberTag } from '@/components/ui/number-mark';
import { contactName, isUnnamed } from '@/lib/format';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { formatPhone } from '@/lib/utils';
import type { KnownPerson } from '@/types/api';

interface Props {
  value: string;
  people: KnownPerson[];
  isWrong: boolean;
  onType: (text: string) => void;
  onChoose: (person: KnownPerson) => void;
  /** The list covers what stands below the field. */
  onShow: (isShown: boolean) => void;
}

/** A name or a phone number, with the customers it could be. The list lies above the window, whose edge would hide it. */
export function PeopleField({ value, people, isWrong, onType, onChoose, onShow }: Props): JSX.Element {
  const numbers = useNumbers().data;
  const field = useRef<HTMLInputElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const isShown = isOpen && people.length > 0;
  const shown = people.map((p) => p.contact.id).join();
  useEffect(() => setAt(-1), [shown]);
  useEffect(() => onShow(isShown), [onShow, isShown]);

  function onKeyDown(e: React.KeyboardEvent): void {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      // Only somebody who is marked: Enter after a name must never pick the first one by itself.
      if (isShown && people[at] && !e.repeat) choose(people[at]);
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || people.length === 0) return;
    e.preventDefault();
    if (!isShown) return setOpen(true);
    setAt(at < 0 ? (step > 0 ? 0 : people.length - 1) : (at + step + people.length) % people.length);
  }

  function choose(person: KnownPerson): void {
    setOpen(false);
    onChoose(person);
    field.current?.focus();
  }

  return (
    <PopoverPrimitive.Root open={isShown} onOpenChange={setOpen}>
      <PopoverPrimitive.Anchor asChild>
        <Input
          ref={field}
          id="new-chat-to"
          data-field="to"
          type="text"
          dir="auto"
          autoComplete="off"
          maxLength={100}
          value={value}
          placeholder="Name or phone number"
          role="combobox"
          aria-expanded={isShown}
          aria-controls="new-chat-people"
          aria-autocomplete="list"
          aria-activedescendant={isShown && at >= 0 ? `new-chat-person-${at}` : undefined}
          aria-invalid={isWrong}
          aria-describedby="new-chat-to-help"
          onChange={(e) => {
            setOpen(true);
            onType(e.target.value);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setOpen(false)}
        />
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          id="new-chat-people"
          role="listbox"
          aria-label="People"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          className="menu people thin-scroll"
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.target === field.current && e.preventDefault()}
          // Pressing a person must not take the cursor out of the field first.
          onMouseDown={(e) => e.preventDefault()}
        >
          {people.map(({ contact, chats }, i) => (
            <button
              key={contact.id}
              ref={i === at ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
              id={`new-chat-person-${i}`}
              type="button"
              role="option"
              tabIndex={-1}
              className="menu-item"
              aria-selected={i === at}
              onClick={() => choose(people[i])}
            >
              <span className="person">
                <span className="cut" dir="auto">
                  {contactName(contact)}
                </span>
                {!(isUnnamed(contact) && !contact.hidden) && (
                  <span className="soft digits">{contact.hidden ? 'number hidden' : formatPhone(contact.waId)}</span>
                )}
              </span>
              <span className="tags">
                {chats.map((c) => (
                  <NumberTag key={c.conversationId} number={numbers?.find((n) => n.id === c.whatsappNumberId)} />
                ))}
              </span>
            </button>
          ))}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
