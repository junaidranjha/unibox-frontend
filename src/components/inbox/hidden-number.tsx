'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { useQuery } from '@tanstack/react-query';
import { ArrowUp, ContactRound, EyeOff } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { configApi } from '@/lib/api/endpoints';
import { contactName, firstName, isUnnamed, whenWords } from '@/lib/format';
import { ASK_TEXT, MAX_ASK, SHARE } from '@/lib/hidden-number';
import { useApprovedFor, useStartApproved } from '@/lib/hooks/use-approved';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { numberName } from '@/lib/number-name';
import { canSend } from '@/lib/number-problems';
import { focusForm } from '@/lib/reply-box';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { useUiStore } from '@/lib/stores/ui.store';
import type { Conversation, WhatsAppNumber } from '@/types/api';

/** Asking a customer for the number they hide: `now`, or why it is not possible. Null where there is nothing to say. */
export function useAsking(conversation: Conversation, number: WhatsAppNumber | undefined): 'now' | { why: string } | null {
  const config = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  const numbers = useNumbers().data;
  const { contact, status, canReply } = conversation;
  const { hidden } = contact;
  if (!config.data?.hiddenNumbers?.enabled || !hidden) return null;
  // The other chat does not always have it: customers can also get a new number and hide it.
  if (hidden.waits) {
    return { why: `You can ask for the number when ${firstName(contactName(contact))}’s two chats are one chat. Maybe the other chat already has it.` };
  }
  if (hidden.askedAt || !number || !canSend(number)) return null;
  if (number.provider !== 'META') {
    const when = canReply ? '' : ' when they write again';
    return { why: `You can’t ask for it from ${numberName(number, numbers)}. Ask the customer in a message${when}.` };
  }
  if (status === 'RESOLVED') return { why: 'Reopen the chat to ask for the number.' };
  return canReply && hidden.tail ? 'now' : { why: `You can ask for the number when ${firstName(contactName(contact))} writes again.` };
}

/** The same as something to press, and what to say beside it. Once the 24 hours are over it takes an approved message. */
function useAskButton(conversation: Conversation, number: WhatsAppNumber | undefined): { ask?: () => void; note?: string } {
  const asking = useAsking(conversation, number);
  const { data } = useApprovedFor(conversation, number);
  const start = useStartApproved(conversation);
  const { id, contact, canReply, replyBlock } = conversation;
  const close = (): void => useUiStore.getState().closeOverlay('details');
  if (asking === 'now') {
    return {
      ask: () => {
        useInboxStore.getState().setAsk(id, ASK_TEXT);
        close();
      },
    };
  }
  const message = !data?.limitReached && data?.messages.find((m) => m.purpose === 'ASK_NUMBER' && !m.block);
  if (!asking || canReply || !contact.hidden?.tail || !message) return { note: asking?.why };
  const who = firstName(contactName(contact));
  const why = {
    TOO_LATE: `${who} last wrote more than 24 hours ago`,
    REFUSED: `${who} last wrote more than 24 hours ago`,
    NOT_SINCE: `${who} has not written since the number was connected again`,
    NOT_YET: `${who} has not written to you yet`,
  }[replyBlock ?? 'TOO_LATE'];
  return {
    ask: () => {
      start(message);
      close();
      focusForm();
    },
    note: `With an approved message, because ${why}.`,
  };
}

/** Stands where the number would. */
export function NumberHidden({ conversation, number }: { conversation: Conversation; number: WhatsAppNumber | undefined }): JSX.Element {
  const { contact } = conversation;
  const { ask, note } = useAskButton(conversation, number);
  const asks = useRef(false);
  const alsoUsername = contact.username && contactName(contact) !== `@${contact.username}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="soft hidden-button">
          <span className="cut">
            {alsoUsername ? (
              <>
                <span className="roomy">
                  @{contact.username}, <span className="lowercase">Number hidden</span>
                </span>
                <span className="tight">Number hidden</span>
              </>
            ) : (
              'Number hidden'
            )}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-[272px]"
        aria-label="Number hidden"
        onCloseAutoFocus={(e) => {
          if (asks.current) e.preventDefault(); // the cursor is in the message
          asks.current = false;
        }}
      >
        <p className="menu-note">
          <b>This customer hides their phone number.</b> You can chat, but not call.
          {contact.hidden?.askedAt && !contact.hidden.waits && ' You asked for the number. It appears here if they share it.'}
          {!ask && note && ` ${note}`}
        </p>
        {ask && (
          <Menu.Item
            className="menu-item"
            onSelect={() => {
              asks.current = true;
              // The menu holds the cursor until it is gone.
              requestAnimationFrame(ask);
            }}
          >
            <ContactRound aria-hidden="true" />
            Ask for their number…
          </Menu.Item>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** In the customer details. */
export function HiddenNumberDetails({
  conversation,
  number,
  now,
}: {
  conversation: Conversation;
  number: WhatsAppNumber | undefined;
  now: number;
}): JSX.Element {
  const { contact } = conversation;
  const { username, hidden } = contact;
  const { ask, note } = useAskButton(conversation, number);
  return (
    <>
      {username && !isUnnamed(contact) && contactName(contact) !== `@${username}` && (
        <>
          <h3>Username</h3>
          <div className="group">
            <div>
              <span className="cut" dir="auto">
                @{username}
              </span>
            </div>
          </div>
        </>
      )}
      <p className="explain">
        This customer hides their phone number in WhatsApp. You can chat as usual, but you can’t call them or find them by number.
      </p>
      {hidden?.askedAt && !hidden.waits && (
        <p className="explain" data-strong>
          You asked for the number {whenWords(hidden.askedAt, now)}. It appears here if they share it.
        </p>
      )}
      {ask && (
        <button type="button" className="pill explain-button" onClick={ask}>
          Ask for their number…
        </button>
      )}
      {note && (
        <p className="explain" data-strong={ask ? undefined : ''}>
          {note}
        </p>
      )}
    </>
  );
}

export const NumberHiddenLabel = (): JSX.Element => (
  <span className="soft inline-flex items-center gap-1">
    <EyeOff className="h-3 w-3 flex-none" aria-hidden="true" />
    Number hidden
  </span>
);

/** In place of the reply box. Sending is the form's. */
export function AskBox({ conversation, text, sendLabel }: { conversation: Conversation; text: string; sendLabel: string }): JSX.Element {
  const input = useRef<HTMLTextAreaElement>(null);
  const { setAsk } = useInboxStore.getState();
  useEffect(() => {
    const el = input.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
    useInboxStore.setState({ isAsking: true });
    return () => useInboxStore.setState({ isAsking: false });
  }, []);
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const stop = (): void => {
    setAsk(conversation.id, undefined);
    requestAnimationFrame(() => document.getElementById('message-text')?.focus());
  };
  return (
    <>
      <div className="ask-top">
        <b className="cut">Ask for their number</b>
        <button type="button" onClick={stop}>
          Cancel
        </button>
      </div>
      <div className="composer-write !pl-[10px]">
        <textarea
          ref={input}
          rows={1}
          dir="auto"
          maxLength={MAX_ASK}
          value={text}
          aria-label="What to say"
          aria-describedby="ask-note"
          onChange={(e) => setAsk(conversation.id, e.target.value)}
          onFocus={() => useInboxStore.setState({ isWriting: true })}
          onBlur={() => useInboxStore.setState({ isWriting: false })}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              stop();
            } else if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button type="submit" className="send" disabled={!text.trim()} aria-label={sendLabel} title={sendLabel}>
          <ArrowUp className="h-4 w-4" strokeWidth={2.6} />
        </button>
      </div>
      <p id="ask-note" className="ask-note">
        {firstName(contactName(conversation.contact))} decides. Nothing is shared unless they tap the button.
      </p>
    </>
  );
}

export const ShareButton = (): JSX.Element => (
  <span className="bubble-button">
    <ContactRound aria-hidden="true" />
    {SHARE}
  </span>
);

/** What the customer will get, where it will land. */
export function AskPreview({ customer, text }: { customer: string; text: string }): JSX.Element {
  return (
    <>
      <div className="author">Not sent yet. {firstName(customer)} will get:</div>
      <div className="bubble" data-preview>
        <span dir="auto">{text}</span>
        <ShareButton />
      </div>
    </>
  );
}
