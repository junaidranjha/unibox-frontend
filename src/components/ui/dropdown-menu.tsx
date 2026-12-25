'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check } from 'lucide-react';
import { forwardRef } from 'react';
import { cn } from '@/lib/utils';

export const DropdownMenu = Menu.Root;
export const DropdownMenuTrigger = Menu.Trigger;

export const DropdownMenuContent = forwardRef<
  React.ElementRef<typeof Menu.Content>,
  React.ComponentPropsWithoutRef<typeof Menu.Content>
>(({ className, sideOffset = 5, ...props }, ref) => (
  <Menu.Portal>
    <Menu.Content
      ref={ref}
      sideOffset={sideOffset}
      collisionPadding={8}
      className={cn('menu thin-scroll max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto', className)}
      {...props}
    />
  </Menu.Portal>
));
DropdownMenuContent.displayName = 'DropdownMenuContent';

/** With `checked` it is one choice of several, and keeps room for the check mark. */
export function DropdownMenuItem({
  checked,
  danger,
  children,
  onSelect,
}: {
  checked?: boolean;
  /** It deletes something. */
  danger?: boolean;
  children: React.ReactNode;
  onSelect: () => void;
}): JSX.Element {
  if (checked === undefined) {
    return (
      <Menu.Item className="menu-item" data-danger={danger ? '' : undefined} onSelect={onSelect}>
        <span className="w-[14px]" />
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
