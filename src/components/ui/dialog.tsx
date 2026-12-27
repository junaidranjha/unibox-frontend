'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { forwardRef, useRef } from 'react';
import { cn } from '@/lib/utils';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogPortal = DialogPrimitive.Portal;
export const DialogClose = DialogPrimitive.Close;

export const DialogOverlay = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    data-window="" // notices look for it
    className={cn(
      'fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = 'DialogOverlay';

/** Of the dialog that is open. A dialog that replaces it, such as the next step, returns there too. */
let currentOpener: HTMLElement | null = null;
/** The dialog that opened last. One that was replaced closes after the next has opened. */
let newest: object | null = null;

/** What to return to. A menu closes as its dialog opens, so then it is the button of that menu. */
function openerOf(focused: Element | null): HTMLElement | null {
  if (focused === document.body) return null; // what had the keyboard is already gone
  const menu = focused?.closest('[role="menu"]');
  const button = menu && document.getElementById(menu.getAttribute('aria-labelledby') ?? '');
  return button ?? (focused as HTMLElement | null);
}

/** For `onOpenAutoFocus`, where the first button is not the first thing to know. The title needs a tabIndex. */
export function startOnTitle(e: Event): void {
  const title = (e.currentTarget as HTMLElement).querySelector('h2');
  if (!title) return;
  e.preventDefault();
  title.focus();
}

export const DialogContent = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    /** Where the keyboard goes afterwards, if not to what opened the dialog. */
    returnFocus?: (opener: HTMLElement | null) => HTMLElement | null | undefined;
  }
>(({ className, children, onOpenAutoFocus, onCloseAutoFocus, onInteractOutside, returnFocus, ...props }, ref) => {
  const opener = useRef<HTMLElement | null>(null);
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        onOpenAutoFocus={(e) => {
          const isReplacing = currentOpener && document.activeElement === document.body;
          opener.current = isReplacing ? currentOpener : openerOf(document.activeElement);
          currentOpener = opener.current;
          newest = opener;
          onOpenAutoFocus?.(e);
        }}
        // Radix only returns to a DialogTrigger, and ours are opened from state.
        onCloseAutoFocus={(e) => {
          if (newest === opener) currentOpener = null;
          onCloseAutoFocus?.(e);
          if (e.defaultPrevented) return;
          e.preventDefault();
          const connected = opener.current?.isConnected ? opener.current : null;
          (returnFocus ? returnFocus(connected) : connected)?.focus();
        }}
        onInteractOutside={(e) => {
          // A notice is on top of the dialog, so using it must not close what is below.
          if ((e.target as Element | null)?.closest?.('[data-sonner-toaster]')) e.preventDefault();
          else onInteractOutside?.(e);
        }}
        className={cn(
          // The animation replaces the transform that centres it, so it needs the same offset.
          'data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-1/2 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-1/2',
          // Names without spaces wrap, or they would push the buttons out of sight.
          'grid-cols-[minmax(0,1fr)] [overflow-wrap:anywhere]',
          'fixed left-[50%] top-[50%] z-50 grid max-h-[calc(100dvh-2rem-2*var(--room-window,0px))] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto translate-x-[-50%] translate-y-[-50%] gap-4 rounded-2xl bg-background p-5 [box-shadow:var(--float)] duration-150 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close className="icon-button touch-target absolute right-3 top-3 max-[760px]:right-1.5 max-[760px]:top-1.5">
          <X className="h-4 w-4" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});
DialogContent.displayName = 'DialogContent';

export function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div className={cn('flex flex-col space-y-1.5', className)} {...props} />
  );
}

export function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div
      className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [form_&]:pt-2', className)}
      {...props}
    />
  );
}

export const DialogTitle = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('pr-8 text-[17px] font-bold leading-tight', className)}
    {...props}
  />
));
DialogTitle.displayName = 'DialogTitle';

export const DialogDescription = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-pretty text-sm text-muted-foreground', className)}
    {...props}
  />
));
DialogDescription.displayName = 'DialogDescription';
