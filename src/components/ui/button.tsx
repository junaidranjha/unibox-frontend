'use client';

import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef } from 'react';
import { cn } from '@/lib/utils';

/** Not half transparent like the others: the words stay readable. While it waits, it ignores the pointer. */
const FILLED_OFF =
  'disabled:bg-[var(--off)] disabled:text-[var(--soft)] disabled:opacity-100 aria-disabled:bg-[var(--off)] aria-disabled:text-[var(--soft)] aria-disabled:opacity-100 aria-disabled:hover:bg-[var(--off)] aria-disabled:active:bg-[var(--off)] focus-visible:outline-offset-2';

// Pointer colours only where there is a pointer: after a tap, a phone would keep them. Not while pressed, or they would win over `active:`.
// The same shape and size as .pill in the inbox, and 44px high for fingers.
const buttonVariants = cva(
  'inline-flex flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium touch:h-11 disabled:pointer-events-none disabled:opacity-50 aria-disabled:cursor-default aria-disabled:opacity-50 [&_svg]:h-3.5 [&_svg]:w-3.5',
  {
    variants: {
      variant: {
        default: `bg-primary text-primary-foreground [@media(hover:hover)]:[&:hover:where(:not(:active))]:bg-[var(--brand-hover)] active:bg-[var(--brand-pressed)] ${FILLED_OFF}`,
        destructive: `bg-destructive text-destructive-foreground [@media(hover:hover)]:[&:hover:where(:not(:active))]:bg-[color-mix(in_srgb,var(--bad)_92%,var(--ink))] active:bg-[color-mix(in_srgb,var(--bad)_84%,var(--ink))] ${FILLED_OFF}`,
        outline:
          'bg-[var(--control)] [box-shadow:var(--shadow-lift)] [@media(hover:hover)]:[&:hover:where(:not(:active))]:bg-[color-mix(in_srgb,var(--control)_94%,var(--ink))] active:bg-[color-mix(in_srgb,var(--control)_87%,var(--ink))] aria-disabled:hover:bg-[var(--control)] aria-disabled:active:bg-[var(--control)]',
        /** Sends from a number, in its colour. */
        number:
          'bg-[var(--n-fill)] text-white [@media(hover:hover)]:[&:hover:where(:not(:active))]:bg-[color-mix(in_srgb,var(--n-fill)_88%,#000)] active:bg-[color-mix(in_srgb,var(--n-fill)_78%,#000)] aria-disabled:bg-[var(--off)] aria-disabled:text-[var(--soft)] aria-disabled:opacity-100 focus-visible:outline-offset-2',
        ghost: '[@media(hover:hover)]:[&:hover:where(:not(:active))]:bg-[var(--fill)] active:bg-[var(--fill-strong)] aria-disabled:hover:bg-transparent aria-disabled:active:bg-transparent',
      },
      size: {
        default: 'h-[30px]',
        /** As high as a text field, for forms that fill a page. */
        lg: 'h-9 text-sm',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Waiting for an answer: does nothing, but keeps the keyboard, which `disabled` would take away. */
  busy?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, busy, onClick, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        aria-disabled={busy || undefined}
        // Also stops Enter in a field of its form, which presses this button.
        onClick={busy ? (e) => e.preventDefault() : onClick}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
