'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCheck,
  Clock,
  Ellipsis,
  Lock,
  Phone,
  PhoneMissed,
  Reply,
  Smile,
  TriangleAlert,
  Video,
} from 'lucide-react';
import { Fragment, memo, useState } from 'react';
import { IconButton } from '@/components/ui/icon-button';
import { doubtWords } from '@/lib/approved';
import { filledText } from '@/lib/approved-text';
import { clockTime, firstName } from '@/lib/format';
import type { MessageTools } from '@/lib/hooks/use-message-tools';
import { deliver, retryMessage } from '@/lib/outbox';
import { reactorName } from '@/lib/reactions';
import { addToDraft, focusForm } from '@/lib/reply-box';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { ShownMessage, TimelineItem } from '@/lib/timeline';
import type { ApprovedForChat, Mentionable, MessageStatus, Note } from '@/types/api';
import { ChargeLine } from './approved-box';
import { FormattedText } from './formatted-text';
import { findMentions } from './mention-list';
import { isMedia, isPicture, MessageMedia } from './message-media';
import { ShareButton } from './hidden-number';
import { MessageQuote, writerOf } from './message-quote';
import { ContactCards, LocationCard } from './shared-content';

const STATE: Record<MessageStatus, string> = {
  PENDING: 'Sending…',
  SENT: 'Sent',
  DELIVERED: 'Delivered',
  READ: 'Read',
  FAILED: 'Not sent',
};

/** From the phone or a device linked to it: we know the number, not the person. */
const SENT_ELSEWHERE = 'Sent in WhatsApp';

const AUTOMATIC = { WELCOME: 'Welcome message, sent automatically', AWAY: 'Away message, sent automatically' };

interface Props {
  item: Extract<TimelineItem, { kind: 'message' }>;
  viewerId: string | undefined;
  /** Set while the number cannot send, to explain why trying again must wait. */
  blocked: string | null;
  /** What the customer can get once their 24 hours are over. Undefined while they are not, or where there is none. */
  approved: ApprovedForChat | undefined;
  /** People also have this number in WhatsApp on a phone. */
  onPhone: boolean;
  /** First name of the customer, when the phone answered by itself and they still wait. */
  stillWaits: string | null;
  getNewMediaUrl: (messageId: string) => Promise<string | null>;
  customer: string;
  numberName: string;
  /** This person works alone, so nobody needs to be told who did something. */
  isAlone: boolean;
  /** Null where messages have no actions. */
  tools: MessageTools | null;
  /** The one message that Tab reaches; arrow keys move between messages. */
  isTabStop: boolean;
  isMenuOpen: boolean;
  isOpeningQuote: boolean;
  onOpenMenu: (messageId: string, from: HTMLElement, isReact: boolean) => void;
  onQuote: (message: ShownMessage) => void;
  onJump: (messageId: string, quotedBy: string) => void;
}

export const MessageBubble = memo(function MessageBubble({
  item,
  viewerId,
  blocked,
  approved,
  onPhone,
  stillWaits,
  getNewMediaUrl,
  customer,
  numberName,
  isAlone,
  tools,
  isTabStop,
  isMenuOpen,
  isOpeningQuote,
  onOpenMenu,
  onQuote,
  onJump,
}: Props): JSX.Element {
  const { message, first, last, newestSent } = item;
  const { automatic } = message;
  const ours = automatic && automatic !== 'PHONE' ? AUTOMATIC[automatic] : null;
  const names = { customer, number: numberName, viewerId };
  const quoted = message.quote?.message;
  const sent = message.direction === 'OUTBOUND';
  const picture = isPicture(message);
  // Our own sends rise into place once; messages loaded from the server do not move.
  const [rise] = useState(() => !!message.outgoing && !message.outgoing.error);
  const flag = (on: boolean): '' | undefined => (on ? '' : undefined);

  const time = (
    <span className="bubble-time bubble-soft">
      {message.editedAt && !message.deleted && 'Edited '}
      {clockTime(message.createdAt)}
      {sent && <Ticks status={message.status} />}
    </span>
  );
  const text = message.text && (
    <span dir="auto">
      <FormattedText text={message.text} />
    </span>
  );

  const shared = message.location ? (
    <LocationCard location={message.location} />
  ) : (
    !!message.contacts?.length && <ContactCards contacts={message.contacts} />
  );

  const sender = sent && message.sentByUserId !== viewerId ? ours ?? message.senderName ?? SENT_ELSEWHERE : '';
  const author = !message.approved ? sender : sender ? `${sender}, approved message` : 'Approved message';

  return (
    <>
      {first && author && <div className="author">{author}</div>}
      <div
        className={rise ? 'bubble rise' : 'bubble'}
        data-out={flag(sent)}
        data-first={flag(first)}
        data-last={flag(last)}
        data-picture={flag(picture)}
        data-message={message.id}
        data-menu={flag(isMenuOpen)}
        role="group"
        aria-label={`${sent ? ours ?? (message.outgoing || message.sentByUserId === viewerId ? 'You' : message.senderName ?? SENT_ELSEWHERE) : customer}, ${clockTime(message.createdAt)}`}
        {...(tools ? { 'data-tools': '', 'aria-keyshortcuts': 'Enter', tabIndex: isTabStop ? 0 : -1 } : { tabIndex: -1 })}
      >
        {message.quote && (
          <MessageQuote
            message={quoted ?? null}
            writer={quoted ? writerOf(quoted, names) : ''}
            onOpen={quoted ? () => onJump(quoted.id, message.id) : undefined}
            isOpening={isOpeningQuote}
            inMenu={!!tools}
          />
        )}
        {isMedia(message) && <MessageMedia message={message} onPhone={onPhone} getNewUrl={getNewMediaUrl} />}
        {picture ? (
          <div className="caption">
            {text}
            {time}
          </div>
        ) : (
          <>
            {shared || text || (!isMedia(message) && <em className="bubble-soft">{message.label ?? 'Unsupported message'}</em>)}
            {time}
            {message.asksForNumber && !message.deleted && <ShareButton />}
          </>
        )}
        {tools && (tools.canQuote || tools.canReact) && (
          <span className="tools">
            {tools.canQuote && (
              <IconButton label="Reply to this message" tabIndex={-1} onClick={() => onQuote(message)}>
                <Reply className="h-4 w-4" />
              </IconButton>
            )}
            {tools.canReact && (
              <IconButton label="React" tabIndex={-1} aria-haspopup="menu" onClick={(e) => onOpenMenu(message.id, e.currentTarget, true)}>
                <Smile className="h-4 w-4" />
              </IconButton>
            )}
            <IconButton
              label="Message actions"
              className="touch-only"
              tabIndex={-1}
              aria-haspopup="menu"
              onClick={(e) => onOpenMenu(message.id, e.currentTarget, false)}
            >
              <Ellipsis className="h-4 w-4" />
            </IconButton>
          </span>
        )}
      </div>
      <Reactions
        message={message}
        customer={customer}
        viewerId={viewerId}
        isAlone={isAlone}
        onReact={tools?.canReact ? (from) => onOpenMenu(message.id, from, true) : undefined}
      />
      {message.status === 'FAILED' ? (
        <Failure message={message} blocked={blocked} approved={approved} onPhone={onPhone} customer={customer} />
      ) : stillWaits && !ours ? (
        <div className="delivery" data-long="">
          Sent by the phone, probably automatic. {stillWaits} still waits.
        </div>
      ) : (
        newestSent && (
          <div className="delivery" data-long={flag(!!stillWaits)}>
            {STATE[message.status]}
            {stillWaits && message.status !== 'PENDING' && `. ${stillWaits} still waits.`}
          </div>
        )
      )}
    </>
  );
});

function Ticks({ status }: { status: MessageStatus }): JSX.Element | null {
  switch (status) {
    case 'PENDING':
      return <Clock aria-label="Sending" />;
    case 'SENT':
      return <Check aria-label="Sent" />;
    case 'DELIVERED':
      return <CheckCheck aria-label="Delivered" />;
    case 'READ':
      return <CheckCheck aria-label="Read" data-read />;
    case 'FAILED':
      return null; // said in words below
  }
}

/** Why a message was not sent, and the safe way on. */
function Failure({ message, blocked, approved, onPhone, customer }: Pick<Props, 'blocked' | 'approved' | 'onPhone' | 'customer'> & { message: ShownMessage }): JSX.Element {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { conversationId, outgoing, text, quote } = message;
  const { setQuote, setApprovedForm, dropOutgoing } = useInboxStore.getState();
  const back = useInboxStore((s) => s.putBack[message.id]);
  const isInBox = useInboxStore((s) => !!(s.drafts[conversationId]?.trim() || s.approvedForms[conversationId]));
  // Read out when it happens, not each time an old failure scrolls into view.
  const [fresh] = useState(() => !!outgoing || Date.now() - new Date(message.createdAt).getTime() < 60_000);

  // Own words fit inside the 24 hours, an approved message after them. It has to be one that still goes out.
  const used = message.approved;
  const same = used && approved?.messages.find((m) => m.id === used.id && !m.block);
  const mayChoose = !!approved && !approved.limitReached && approved.messages.some((m) => !m.block);
  const isTimely = used ? !!same && mayChoose : !approved;
  const mayRetry = message.canRetry && isTimely && !back;

  async function tryAgain(): Promise<void> {
    if (busy) return;
    // Nobody answered, so it may have gone out. The server knows its clientId, and compares everything else itself.
    if (outgoing) {
      deliver(qc, outgoing);
      return;
    }
    // It became advertising since, its words changed, or the customer got another one: the form comes before anybody pays.
    const hasOther = !!approved?.sentAt && approved.sentAt > message.createdAt;
    if (used && same && (hasOther || same.isAdvertising !== used.isAdvertising || filledText(same.text, used.values) !== text)) {
      copyToReply();
      return;
    }
    setBusy(true);
    await retryMessage(qc, message);
    setBusy(false);
  }

  function copyToReply(): void {
    putBack();
    if (used && same) {
      setApprovedForm(conversationId, { id: used.id, name: same.name, values: used.values, afterId: (outgoing ? outgoing.approved?.afterId : approved?.sentId) ?? null });
      focusForm();
      return;
    }
    addToDraft(conversationId, text ?? '');
    // One the server did not take may have failed because of the message it answers.
    if (quote?.message && !outgoing) setQuote(conversationId, quote);
    document.getElementById('message-text')?.focus();
  }

  /** From here on only one way to send it is left, so that nobody gets it twice. */
  function putBack(): void {
    useInboxStore.setState((s) => ({ putBack: { ...s.putBack, [message.id]: { conversationId, isSent: false } } }));
  }

  function choose(): void {
    if (!used && text) {
      addToDraft(conversationId, text);
      putBack();
    }
    // What stood in its blanks fits most others too.
    if (used) useInboxStore.setState((s) => ({ blankValues: { ...s.blankValues, [conversationId]: { ...used.values, ...s.blankValues[conversationId] } } }));
    useInboxStore.setState({ isChoosing: true });
  }

  const copy = text && (
    <button type="button" onClick={copyToReply}>
      Copy to reply box
    </button>
  );
  const reason = message.unconfirmed
    ? doubtWords(message.errorMessage, { who: firstName(customer), isApproved: !!used, onPhone })
    : `Not sent. ${message.errorMessage ?? ''}`;
  return (
    <div className="failure" role={fresh ? 'alert' : undefined}>
      <TriangleAlert aria-hidden="true" />
      <span>
        {reason}{' '}
        {message.canRetry && blocked ? (
          blocked
        ) : back?.isSent ? null : mayRetry ? (
          <>
            <button type="button" aria-disabled={busy || undefined} onClick={() => void tryAgain()}>
              Try again
            </button>
            {used && <> {copy}</>}
          </>
        ) : mayChoose ? (
          <button type="button" aria-haspopup="dialog" onClick={choose}>
            Choose a message…
          </button>
        ) : back && isInBox ? (
          'Your words are in the reply box.'
        ) : (
          copy
        )}
        {outgoing && (
          <>
            {' '}
            <button type="button" className="ml-1.5" onClick={() => dropOutgoing(outgoing.clientId)}>
              Remove
            </button>
          </>
        )}
        {mayRetry && !blocked && same && <ChargeLine isAdvertising={same.isAdvertising} />}
      </span>
    </div>
  );
}

/** On the edge of the message they belong to. The one of this number says who gave it. */
function Reactions({
  message,
  customer,
  viewerId,
  isAlone,
  onReact,
}: {
  message: ShownMessage;
  customer: string;
  viewerId: string | undefined;
  isAlone: boolean;
  onReact?: (from: HTMLElement) => void;
}): JSX.Element | null {
  const { customerReaction: theirs, ownReaction: ours, ownReactionBy: by } = message;
  if (!theirs && !ours) return null;
  const who = reactorName(by, viewerId);
  const isQuiet = isAlone && who === 'You';
  const own = (
    <>
      <i>{ours}</i>
      {isQuiet ? <span className="sr-only">Your reaction</span> : who}
    </>
  );
  const title = !by ? 'Reaction made on the phone' : isQuiet ? 'Your reaction' : `${who === 'You' ? who : by.name ?? who} reacted`;
  return (
    <div className="reactions" data-out={message.direction === 'OUTBOUND' ? '' : undefined}>
      {theirs && (
        <span className="reaction" title={`${customer} reacted`}>
          <i>{theirs}</i>
          <span className="sr-only">from {customer}</span>
        </span>
      )}
      {ours &&
        (onReact ? (
          <button type="button" className="reaction" title={title} aria-haspopup="menu" onClick={(e) => onReact(e.currentTarget)}>
            {own}
          </button>
        ) : (
          <span className="reaction" title={title}>
            {own}
          </span>
        ))}
    </div>
  );
}

export function CallEvent({ message }: { message: ShownMessage }): JSX.Element {
  const label = message.label ?? '';
  const missed = label.startsWith('Missed');
  const Icon = missed ? PhoneMissed : /video/i.test(label) ? Video : Phone;
  return (
    <div className="event" data-message={message.id} data-missed={missed ? '' : undefined} tabIndex={-1}>
      <Icon aria-hidden="true" />
      {label}
      <span className="soft digits">{clockTime(message.createdAt)}</span>
    </div>
  );
}

export const TeamNote = memo(function TeamNote({
  note,
  viewerId,
  people,
}: {
  note: Note;
  viewerId: string | undefined;
  people: Mentionable[];
}): JSX.Element {
  return (
    <>
      <div className="author">
        <Lock aria-hidden="true" />
        Team note from {note.authorId === viewerId ? 'you' : note.authorName}
      </div>
      <div className="bubble !self-end" data-note>
        <span dir="auto">
          <Mentions text={note.text} people={people} />
        </span>
        <span className="bubble-time">{clockTime(note.createdAt)}</span>
      </div>
    </>
  );
});

function Mentions({ text, people }: { text: string; people: Mentionable[] }): JSX.Element {
  const mentions = findMentions(text, people).filter((m) => m.people.length > 0);
  return (
    <>
      {mentions.map(({ start, end }, i) => (
        <Fragment key={start}>
          {text.slice(mentions[i - 1]?.end ?? 0, start)}
          <mark>{text.slice(start, end)}</mark>
        </Fragment>
      ))}
      {text.slice(mentions.at(-1)?.end ?? 0)}
    </>
  );
}
