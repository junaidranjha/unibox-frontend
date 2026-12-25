'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check } from 'lucide-react';
import { forwardRef, useRef } from 'react';
import { cn } from '@/lib/utils';

export const DropdownMenu = Menu.Root;
export const DropdownMenuTrigger = Menu.Trigger;

/** Letters typed within this time belong to one word. */
const TYPING_MS = 1_000;

/**
 * Typing the start of a word moves to its item. Radix does this too, but our production build drops
 * the line of @radix-ui/react-menu that remembers earlier letters, so "ch" would look for "h".
 */
function useTypeToFind(): (e: React.KeyboardEvent<HTMLElement>) => void {
  const typed = useRef({ text: '', at: 0 });
  return (e) => {
    if (e.key.length !== 1 || e.key === ' ' || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); // also keeps Radix from looking
    const now = Date.now();
    const before = now - typed.current.at < TYPING_MS ? typed.current.text : '';
    const text = before + e.key.toLowerCase();
    typed.current = { text, at: now };

    const items = [
      ...e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([data-disabled])'),
    ];
    // The same letter again goes to the next item with it.
    const again = [...text].every((letter) => letter === text[0]);
    const words = again ? text[0] : text;
    const from = Math.max(0, items.indexOf(document.activeElement as HTMLElement) + (again ? 1 : 0));
    const inOrder = [...items.slice(from), ...items.slice(0, from)];
    const label = (item: HTMLElement): string => (item.textContent ?? '').trim().toLowerCase();
    const found =
      inOrder.find((item) => label(item).startsWith(words)) ??
      inOrder.find((item) => label(item).includes(` ${words}`));
    found?.focus();
  };
}

export const DropdownMenuContent = forwardRef<
  React.ElementRef<typeof Menu.Content>,
  React.ComponentPropsWithoutRef<typeof Menu.Content>
>(({ className, sideOffset = 5, ...props }, ref) => {
  const onKeyDown = useTypeToFind();
  return (
    <Menu.Portal>
      <Menu.Content
        ref={ref}
        sideOffset={sideOffset}
        collisionPadding={8}
        onKeyDown={onKeyDown}
        className={cn('menu thin-scroll max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto', className)}
        {...props}
      />
    </Menu.Portal>
  );
});
DropdownMenuContent.displayName = 'DropdownMenuContent';

/** With `checked` it is one choice of several, and keeps room for the check mark. */
export function DropdownMenuItem({
  checked,
  danger,
  disabled,
  children,
  onSelect,
}: {
  checked?: boolean;
  /** It deletes something. */
  danger?: boolean;
  /** Only says something, such as that the choices are still loading. */
  disabled?: boolean;
  children: React.ReactNode;
  onSelect?: (e: Event) => void;
}): JSX.Element {
  if (checked === undefined) {
    return (
      <Menu.Item className="menu-item" data-danger={danger ? '' : undefined} disabled={disabled} onSelect={onSelect}>
        <span className="w-[14px] flex-none" />
        {children}
      </Menu.Item>
    );
  }
  return (
    <Menu.CheckboxItem className="menu-item" checked={checked} onSelect={onSelect}>
      <Check className={cn(!checked && 'invisible')} strokeWidth={2.4} />
      {children}
    </Menu.CheckboxItem>
  );
}

export const DropdownMenuSeparator = (): JSX.Element => <Menu.Separator className="menu-line" />;
export const DropdownMenuLabel = ({ children }: { children: React.ReactNode }): JSX.Element => (
  <Menu.Label className="menu-title">{children}</Menu.Label>
);
