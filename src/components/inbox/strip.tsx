'use client';

import { ChevronDown, ChevronUp, X, type LucideIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IconButton } from '@/components/ui/icon-button';
import { useMedia } from '@/lib/hooks/use-media';
import type { ShortText } from '@/lib/number-problems';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { ONE_COLUMN } from '@/lib/stores/ui.store';

export function ShortLine({ text: [name, text] }: { text: ShortText }): JSX.Element {
  return (
    <span className="short">
      {name && <span className="cut">{name}</span>}
      <span>{text}</span>
    </span>
  );
}

/** In an open chat on a phone it is one line, which opens. */
export function Strip({
  isBad,
  isBusy,
  icon: Icon,
  title,
  short,
  text,
  hideLabel,
  onHide,
  children,
}: {
  isBad?: boolean;
  isBusy?: boolean;
  icon: LucideIcon;
  title: string;
  short: ShortText;
  text: string;
  hideLabel?: string;
  onHide?: () => void;
  children: React.ReactNode;
}): JSX.Element {
  const isPhone = useMedia(ONE_COLUMN);
  const isChatOpen = useInboxStore((s) => !!s.selectedConversationId);
  const isFolded = isPhone && isChatOpen;
  const [isOpen, setOpen] = useState(false);
  useEffect(() => {
    if (!isFolded) setOpen(false);
  }, [isFolded]);
  const strip = useRef<HTMLDivElement>(null);
  // It can go by itself, with the keyboard on one of its buttons.
  useLayoutEffect(() => {
    const { current } = strip;
    const notices = current?.closest<HTMLElement>('[data-notices]');
    return () => {
      if (current?.contains(document.activeElement)) notices?.focus();
    };
  }, []);
  const icon = <Icon className={isBusy ? 'motion-safe:animate-spin' : undefined} aria-hidden="true" />;
  const bad = isBad ? '' : undefined;
  return (
    <div ref={strip} role={isBad ? 'alert' : 'status'}>
      {isFolded && (
        <button
          type="button"
          className="strip-line"
          data-bad={bad}
          aria-expanded={isOpen}
          onMouseDown={(e) => e.preventDefault()} // the cursor stays in the reply box
          onClick={() => setOpen(!isOpen)}
        >
          {icon}
          <ShortLine text={short} />
          {isOpen ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </button>
      )}
      {(!isFolded || isOpen) && (
        <div className="strip" data-bad={bad} data-opened={isFolded ? '' : undefined}>
          {icon}
          <p>
            <b>{title}</b> {text}
          </p>
          <div className="strip-buttons">{children}</div>
          {onHide && (
            <IconButton label={hideLabel!} onClick={onHide}>
              <X className="h-4 w-4" />
            </IconButton>
          )}
        </div>
      )}
    </div>
  );
}
