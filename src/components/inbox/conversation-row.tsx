'use client';

import { AlarmClock, Clock } from 'lucide-react';
import { memo } from 'react';
import { colorOf, NumberTag } from '@/components/ui/number-mark';
import { PersonAvatar } from '@/components/ui/person-avatar';
import { idName } from '@/lib/hidden-number';
import { contactName, firstName, listTime, previewLine, waitTime } from '@/lib/format';
import { useHasApproved } from '@/lib/hooks/use-approved';
import { laterHint, leftShort, timeLeft } from '@/lib/reply-time';
import { isBack, toCome, whenShort, whenText } from '@/lib/reminder';
import { looksUnread, markWords } from '@/lib/unread';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { Conversation, WhatsAppNumber } from '@/types/api';

interface Props {
  conversation: Conversation;
  number: WhatsAppNumber | undefined;
  viewerId: string | undefined;
  open: boolean;
  /** The one row that Tab reaches; arrow keys move between rows. */
  tabStop: boolean;
  menuOpen: boolean;
  mentioned: boolean;
  search: string;
  now: number;
}

export const ConversationRow = memo(function ConversationRow({
  conversation: c,
  number,
  viewerId,
  open,
  tabStop,
  menuOpen,
  mentioned,
  search,
  now,
}: Props): JSX.Element {
  const resolved = c.status === 'RESOLVED';
  const waiting = !resolved && c.waitingSince;
  const left = waiting ? timeLeft(c, now) : null;
  // Like WhatsApp: a reply that was started but not sent shows in the list.
  const draft = useInboxStore((s) => (open ? undefined : s.drafts[c.id]));
  const approved = useInboxStore((s) => (open ? undefined : s.approvedForms[c.id]?.name));
  const noteDraft = useInboxStore((s) => (open ? undefined : s.noteDrafts[c.id]));
  const file = useInboxStore((s) => (open ? undefined : s.files[c.id]));
  // A failed one matters more than one that is still on its way.
  const outgoing = useInboxStore(
    ({ outbox }) =>
      outbox.findLast((m) => m.conversationId === c.id && m.error) ??
      outbox.findLast((m) => m.conversationId === c.id),
  );
  const hasApproved = useHasApproved(number);
  const preview = previewLine(c, viewerId, number, { outgoing, draft, approved, noteDraft, file });
  // What was found, unless a message still has to be sent again.
  const found = !outgoing?.error && c.matchedText;
  const name = contactName(c.contact);
  const tail = name === idName(c.contact) ? name.lastIndexOf(' ') : undefined;
  const holder = c.assignment;
  const who = resolved ? 'Resolved' : !holder ? 'Unassigned' : holder.userId === viewerId ? 'You' : firstName(holder.userName);
  const reminder = toCome(c);
  return (
    <button
      type="button"
      className="chat-row"
      data-conversation={c.id}
      data-color={colorOf(number)}
      data-unread={looksUnread(c) ? '' : undefined}
      data-menu={menuOpen ? '' : undefined}
      aria-current={open || undefined}
      tabIndex={tabStop ? 0 : -1}
    >
      <PersonAvatar name={name} />
      <span className="min-w-0">
        <span className="line">
          <span className="flex min-w-0 font-semibold" title={name}>
            <span className="cut" dir="auto">
              {name.slice(0, tail)}
            </span>
            {/* What tells customers without a name apart is never cut off. */}
            {tail && <span className="flex-none whitespace-pre">{name.slice(tail)}</span>}
          </span>
          {(waiting || c.lastMessageAt) && (
            <time
              dateTime={(left && c.canReplyUntil) || waiting || c.lastMessageAt || undefined}
              data-waiting={waiting ? '' : undefined}
              title={left ? laterHint(number, hasApproved) : undefined}
            >
              {left && (
                <>
                  <Clock aria-hidden="true" />
                  <span className="sr-only">Time to answer: </span>
                </>
              )}
              {left ? `${leftShort(left)} left` : waiting ? `waiting ${waitTime(waiting, now)}` : listTime(c.lastMessageAt!, now)}
            </time>
          )}
        </span>
        <span className="line">
          <span className="preview cut" dir="auto" data-failed={preview.failed && !found ? '' : undefined}>
            {found ? <Highlighted text={found} words={search} /> : preview.text}
          </span>
          {mentioned && (
            <span className="count-badge" data-kind="mention" aria-label="You were mentioned in a team note">
              @
            </span>
          )}
          {c.unreadCount > 0 && (
            <span className="count-badge" aria-label={`${c.unreadCount} unread`}>
              {c.unreadCount > 99 ? '99+' : c.unreadCount}
            </span>
          )}
          {c.unreadCount === 0 && c.unreadMark && (
            <span className="unread-dot" role="img" title={markWords(c, viewerId)} aria-label={markWords(c, viewerId)} />
          )}
        </span>
        <span className="line mt-[3px] text-xs">
          <NumberTag number={number} />
          {isBack(c, viewerId) ? (
            <span className="new-tag">Reminder</span>
          ) : holder?.isNew && holder.userId === viewerId && !reminder ? (
            <span className="new-tag">New to you</span>
          ) : reminder ? (
            <span className="soft row-reminder" title={`Reminder ${whenText(reminder.at, now)}`}>
              <AlarmClock aria-hidden="true" />
              <span className="sr-only">Reminder </span>
              {whenShort(reminder.at, now)}, {who}
            </span>
          ) : (
            <span className="soft flex-none">{who}</span>
          )}
        </span>
      </span>
    </button>
  );
});

function Highlighted({ text, words }: { text: string; words: string }): JSX.Element {
  const at = text.toLowerCase().indexOf(words.trim().toLowerCase());
  if (at < 0 || !words.trim()) return <>{text}</>;
  const end = at + words.trim().length;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, end)}</mark>
      {text.slice(end)}
    </>
  );
}
