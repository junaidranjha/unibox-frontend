'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, CornerLeftUp, Reply } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { copyText } from '@/lib/copy';
import type { MessageTools } from '@/lib/hooks/use-message-tools';
import { isOwnReaction, QUICK_EMOJI, react, reactorName } from '@/lib/reactions';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { ShownMessage } from '@/lib/timeline';
import type { Message, NumberColor } from '@/types/api';

export interface MessageMenuAt {
  messageId: string;
  /** Only the emoji, from the smile next to a message or from its reaction. */
  isReact: boolean;
  /** A point, or the button that opened it. */
  x: number;
  y: number;
  height: number;
  byKeyboard: boolean;
}

/** The row of a message: its bubble, or the line of a call. */
export const bubbleOf = (messageId: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-message="${CSS.escape(messageId)}"]`);

/** Answer this message: its quote goes above the reply box. */
export function quoteMessage(m: Message): void {
  const { id, direction, type, text, label, mediaUrl, sentByUserId, senderName, automatic, createdAt } = m;
  const message = { id, direction, type, text, label, mediaUrl, sentByUserId, senderName, automatic, createdAt };
  useInboxStore.getState().setQuote(m.conversationId, { message });
}

/** What can be done with one message: right-click, press and hold, Enter, or the buttons next to it. */
export function MessageMenu({
  message,
  at,
  tools: { canQuote, canReact },
  why,
  numberName,
  color,
  viewerId,
  onShowOriginal,
  onClose,
}: {
  message: ShownMessage;
  at: MessageMenuAt;
  tools: MessageTools;
  /** Why replying to it and reacting do not work now. */
  why: string | null;
  numberName: string;
  /** Of the number. The menu stands outside the chat, which has it otherwise. */
  color: NumberColor;
  viewerId: string;
  onShowOriginal: (messageId: string) => void;
  onClose: () => void;
}): JSX.Element {
  const qc = useQueryClient();
  const content = useRef<HTMLDivElement>(null);
  const goesToBox = useRef(false);
  const goesToOriginal = useRef(false);
  const original = message.quote?.message;
  const { ownReaction, ownReactionBy } = message;
  const isMine = isOwnReaction(message, viewerId);

  // With the keyboard an action is ready to be chosen, but never “Remove”. Radix knows that only for its own trigger.
  useEffect(() => {
    if (!at.byKeyboard) return;
    const frame = requestAnimationFrame(() =>
      (content.current?.querySelector<HTMLElement>('[data-first]') ?? content.current?.querySelector<HTMLElement>('[role^="menuitem"]'))?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [at.byKeyboard]);

  /** The emoji are one line, so left and right move between them too. */
  function onRowKeys(e: React.KeyboardEvent<HTMLElement>): void {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
  }

  return (
    <DropdownMenu open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuTrigger asChild>
        <span className="pointer-events-none fixed w-0" style={{ left: at.x, top: at.y, height: at.height }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        ref={content}
        align="start"
        sideOffset={at.height ? 5 : 0}
        aria-label={at.isReact ? 'React' : 'Message'}
        className={(canReact && !at.isReact) || (ownReaction && !isMine) || why ? 'w-[272px] touch:w-[300px]' : undefined}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          const next = goesToBox.current ? document.getElementById('message-text') : bubbleOf(message.id);
          next?.focus({ preventScroll: true });
          // Only now: an open menu holds the cursor.
          if (goesToOriginal.current && original) onShowOriginal(original.id);
        }}
      >
        {canReact && (
          <>
            <Menu.Group className="quick" data-color={color} aria-label="React" onKeyDown={onRowKeys}>
              {QUICK_EMOJI.map((emoji) => {
                const isChosen = isMine && ownReaction === emoji;
                return (
                  <Menu.CheckboxItem
                    key={emoji}
                    checked={isChosen}
                    textValue=""
                    aria-label={isChosen ? `${emoji}, your reaction` : `React with ${emoji}`}
                    // Only “Remove” removes, so pressing the same one twice changes nothing.
                    onSelect={() => !isChosen && react(qc, message, { emoji, viewerId })}
                  >
                    {emoji}
                  </Menu.CheckboxItem>
                );
              })}
            </Menu.Group>
            {ownReaction && !isMine && (
              <p className="menu-note">
                <b>
                  {ownReactionBy
                    ? `${reactorName(ownReactionBy, viewerId)} reacted ${ownReaction}.`
                    : `Somebody reacted ${ownReaction} on the phone.`}
                </b>{' '}
                The customer sees one reaction from {numberName}, so yours replaces it.
              </p>
            )}
            {ownReaction && (
              <>
                {at.isReact && <DropdownMenuSeparator />}
                <Menu.Item className="menu-item" onSelect={() => react(qc, message, { emoji: null, viewerId })}>
                  <span className="w-[14px] flex-none" />
                  Remove {ownReaction}
                </Menu.Item>
              </>
            )}
          </>
        )}
        {!at.isReact && (
          <>
            {canReact && (canQuote || message.text || original) && <DropdownMenuSeparator />}
            {canQuote && (
              <Menu.Item
                className="menu-item"
                data-first=""
                aria-keyshortcuts="R"
                onSelect={() => {
                  goesToBox.current = true;
                  quoteMessage(message);
                }}
              >
                <Reply aria-hidden="true" />
                Reply to this message
                <span className="hint" aria-hidden="true">
                  R
                </span>
              </Menu.Item>
            )}
            {message.text && (
              <Menu.Item className="menu-item" data-first="" onSelect={() => void copyText(message.text!)}>
                <Copy aria-hidden="true" />
                Copy text
              </Menu.Item>
            )}
            {original && (
              <Menu.Item className="menu-item" data-first="" onSelect={() => void (goesToOriginal.current = true)}>
                <CornerLeftUp aria-hidden="true" />
                Show the original
              </Menu.Item>
            )}
            {why && <p className="menu-note">{why}</p>}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
