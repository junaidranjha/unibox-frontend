'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCheck,
  Clock,
  Lock,
  Phone,
  PhoneMissed,
  TriangleAlert,
  Video,
} from 'lucide-react';
import { Fragment, memo, useState } from 'react';
import { toast } from 'sonner';
import { apiErrorMessage } from '@/lib/api/errors';
import { clockTime } from '@/lib/format';
import { deliver, retryMessage } from '@/lib/outbox';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { ShownMessage, TimelineItem } from '@/lib/timeline';
import type { Mentionable, MessageStatus, Note } from '@/types/api';
import { FormattedText } from './formatted-text';
import { findMentions } from './mention-list';
import { isMedia, isPicture, MessageMedia } from './message-media';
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

interface Props {
  item: Extract<TimelineItem, { kind: 'message' }>;
  viewerId: string | undefined;
  /** Set while the number cannot send, to explain why trying again must wait. */
  blocked: string | null;
  /** People also have this number in WhatsApp on a phone. */
  onPhone: boolean;
  getNewMediaUrl: (messageId: string) => Promise<string | null>;
}

export const MessageBubble = memo(function MessageBubble({
  item,
  viewerId,
  blocked,
  onPhone,
  getNewMediaUrl,
}: Props): JSX.Element {
  const { message, first, last, newestSent } = item;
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

  return (
    <>
      {sent && first && message.sentByUserId !== viewerId && (
        <div className="author">{message.senderName ?? SENT_ELSEWHERE}</div>
      )}
      <div
        className={rise ? 'bubble rise' : 'bubble'}
        data-out={flag(sent)}
        data-first={flag(first)}
        data-last={flag(last)}
        data-picture={flag(picture)}
      >
        <span className="sr-only">{sent ? `${message.senderName ?? (message.outgoing ? 'You' : SENT_ELSEWHERE)}: ` : 'Customer: '}</span>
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
          </>
        )}
      </div>
      <Reactions message={message} sent={sent} />
      {message.status === 'FAILED' ? (
        <Failure message={message} blocked={blocked} />
      ) : (
        newestSent && <div className="delivery">{STATE[message.status]}</div>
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
function Failure({ message, blocked }: { message: ShownMessage; blocked: string | null }): JSX.Element {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { drafts, setDraft, dropOutgoing } = useInboxStore();
  const { conversationId, outgoing, text } = message;
  // Read out when it happens, not each time an old failure scrolls into view.
  const [fresh] = useState(() => !!outgoing || Date.now() - new Date(message.createdAt).getTime() < 60_000);

  async function tryAgain(): Promise<void> {
    if (outgoing) {
      deliver(qc, outgoing);
      return;
    }
    setBusy(true);
    try {
      await retryMessage(qc, message);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not send it. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  function copyToReply(): void {
    const draft = drafts[conversationId]?.trim();
    setDraft(conversationId, draft ? `${draft}\n${text ?? ''}` : text ?? '');
    document.getElementById('message-text')?.focus();
  }

  const reason = message.errorMessage;
  return (
    <div className="failure" role={fresh ? 'alert' : undefined}>
      <TriangleAlert aria-hidden="true" />
      <span>
        {message.unconfirmed ? reason : `Not sent. ${reason ?? ''}`}{' '}
        {message.canRetry && blocked ? (
          blocked
        ) : message.canRetry ? (
          <button type="button" disabled={busy} onClick={() => void tryAgain()}>
            Try again
          </button>
        ) : (
          text && (
            <button type="button" onClick={copyToReply}>
              Copy to reply box
            </button>
          )
        )}
        {outgoing && (
          <>
            {' '}
            <button type="button" className="ml-1.5" onClick={() => dropOutgoing(outgoing.clientId)}>
              Remove
            </button>
          </>
        )}
      </span>
    </div>
  );
}

/** Small, on the edge of the message it belongs to, like in WhatsApp. */
function Reactions({ message, sent }: { message: ShownMessage; sent: boolean }): JSX.Element | null {
  const { customerReaction, ownReaction } = message;
  const given = [
    customerReaction && `The customer reacted with ${customerReaction}`,
    ownReaction && `Reacted with ${ownReaction} in WhatsApp`,
  ].filter(Boolean);
  if (given.length === 0) return null;
  const label = given.join('. ');
  return (
    <div className="reactions" role="img" data-out={sent ? '' : undefined} aria-label={label} title={label}>
      {customerReaction}
      {ownReaction !== customerReaction && ownReaction}
      {ownReaction && ownReaction === customerReaction && <span className="digits">2</span>}
    </div>
  );
}

export function CallEvent({ message }: { message: ShownMessage }): JSX.Element {
  const label = message.label ?? '';
  const missed = label.startsWith('Missed');
  const Icon = missed ? PhoneMissed : /video/i.test(label) ? Video : Phone;
  return (
    <div className="event" data-missed={missed ? '' : undefined}>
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
