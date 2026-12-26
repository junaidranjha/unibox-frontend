'use client';

import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, ChevronUp, Clock, FileText, Lock, Plus, TriangleAlert, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { IconButton } from '@/components/ui/icon-button';
import { NumberTag } from '@/components/ui/number-mark';
import { patchLoaded, refetchLatest } from '@/lib/api/cache';
import { conversationsApi } from '@/lib/api/endpoints';
import { apiErrorMessage, apiErrorStatus } from '@/lib/api/errors';
import { contactName, fileSize, firstName } from '@/lib/format';
import { useConversationActions } from '@/lib/hooks/use-conversation-actions';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useMedia } from '@/lib/hooks/use-media';
import { useCanFix, useNumberProblem, useReader } from '@/lib/hooks/use-number-problems';
import { useObjectUrl } from '@/lib/hooks/use-object-url';
import { signalTyping } from '@/lib/hooks/use-socket';
import { numberName, numberTail } from '@/lib/number-name';
import { sendMessage } from '@/lib/outbox';
import {
  canSend,
  fixLabel,
  isDoubted,
  lostMeaning,
  lostShort,
  lostTitle,
  outageOf,
  testComesFirst,
  testLabel,
  type ShortText,
  whoActs,
} from '@/lib/number-problems';
import { heldWords, laterWords, leftTime, replyClosed, timeLeft } from '@/lib/reply-time';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { LITTLE_ROOM, useUiStore } from '@/lib/stores/ui.store';
import { ACCEPTED_FILES, attachFile } from '@/lib/upload';
import { formatPhone } from '@/lib/utils';
import type { Conversation, Mentionable, Note, WhatsAppNumber } from '@/types/api';
import { EmojiMenu } from './emoji-menu';
import {
  findMentions,
  matchPeople,
  MentionList,
  MENTION_LIST_ID,
  mentionOptionId,
  mentionQuery,
} from './mention-list';
import { ShortLine } from './number-strip';
import { SavedRepliesMenu } from './saved-replies';
import { APP_NAME } from '@/lib/brand';

const MAX_TEXT = 4096;
const CLOSED_ID = 'reply-closed';
/** Pressing something else takes the cursor away for a moment. */
const LEAVING_MS = 160;
const MAX_CAPTION = 1024;
const MAX_NOTE = 4000;
/** The space left is shown when it gets this small. */
const COUNT_FROM = 200;

/** After a button of the chat is gone. On a phone the reply box would open the keyboard over the messages. */
export function focusChat(): void {
  const box = matchMedia('(min-width: 761px)').matches && document.getElementById('message-text');
  (box || document.querySelector<HTMLElement>('.messages'))?.focus({ preventScroll: true });
}

interface Props {
  conversation: Conversation;
  number: WhatsAppNumber | undefined;
  /** Called after sending, so the thread can show the newest message. */
  onSent: () => void;
  onReconnect: () => void;
}

export function Composer({ conversation, number, onSent, onReconnect }: Props): JSX.Element {
  const { id, contact, status } = conversation;
  const { setStatus } = useConversationActions();
  const name = contactName(contact);
  const unsent = useInboxStore((s) => !!(s.drafts[id]?.trim() || s.noteDrafts[id]?.trim() || s.files[id]));

  if (status === 'RESOLVED') {
    return (
      <div className="notice">
        <span>
          This chat is resolved. A new message from {name} opens it again.
          {unsent && ' What you had not sent is kept.'}
        </span>
        <button type="button" className="pill" onClick={() => setStatus(conversation, 'OPEN')}>
          Reopen
        </button>
      </div>
    );
  }
  return (
    <WriteBox key={id} conversation={conversation} number={number} onSent={onSent} onReconnect={onReconnect} />
  );
}

function WriteBox({ conversation, number, onSent, onReconnect }: Props): JSX.Element {
  const { id: conversationId, contact } = conversation;
  const qc = useQueryClient();
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'reply' | 'note'>(() => {
    // Continue where this person stopped. A note that opens as a reply could reach the customer.
    const { drafts, noteDrafts, files } = useInboxStore.getState();
    const onlyNote = noteDrafts[conversationId]?.trim() && !drafts[conversationId]?.trim();
    return onlyNote && !files[conversationId] ? 'note' : 'reply';
  });
  const [cursor, setCursor] = useState(0);
  const nextCursor = useRef<number | null>(null);
  const [activeMention, setActiveMention] = useState(0);
  const [mentionsClosed, setMentionsClosed] = useState(false);

  const note = mode === 'note';
  const draft = useInboxStore((s) => s.drafts[conversationId] ?? '');
  const noteDraft = useInboxStore((s) => s.noteDrafts[conversationId] ?? '');
  const file = useInboxStore((s) => s.files[conversationId]);
  const { setDraft, setNoteDraft, setFile } = useInboxStore.getState();
  const text = note ? noteDraft : draft;
  const setText = note ? setNoteDraft : setDraft;

  const connected = canSend(number);
  const working = connected && conversation.canReply;
  const closed = !note && connected && !conversation.canReply && !!number;
  // It can close while somebody writes. Then the box stays until they leave it, and only sending stops. Its
  // menus belong to it, and so does another window: people look things up while they write.
  const [isInside, setInside] = useState(false);
  const [mayFinish, setMayFinish] = useState(false);
  const isOpen = !note && working;
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    setMayFinish(closed && isInside && (!!draft.trim() || !!file));
  }
  const isHeld = closed && mayFinish;
  const over = closed && !isHeld;
  const name = contactName(contact);
  const numbers = useNumbers().data;
  const label = note ? 'Add note' : `Send from ${number ? numberName(number, numbers) : 'your number'}`;

  const mentionable = queryOptions({
    queryKey: ['mentionable', conversationId],
    queryFn: () => conversationsApi.mentionable(conversationId),
  });
  const people = useQuery({ ...mentionable, enabled: note }).data;
  const query = note && !mentionsClosed ? mentionQuery(text.slice(0, cursor)) : null;
  const matches = query === null ? [] : matchPeople(people ?? [], query);
  const active = Math.min(activeMention, matches.length - 1);

  const addNote = useMutation({
    mutationFn: async (v: { text: string }) => {
      const everyone = v.text.includes('@') ? await qc.ensureQueryData(mentionable) : [];
      const mentions = findMentions(v.text, everyone);
      const nobody = mentions.find((m) => m.people.length === 0);
      const created = await conversationsApi.addNote(conversationId, {
        text: v.text,
        mentionedUserIds: [...new Set(mentions.flatMap((m) => m.people.map((p) => p.userId)))],
      });
      if (nobody) {
        const typed = v.text.slice(nobody.start, nobody.end);
        toast.message(`${typed} was not notified. They cannot see this chat, or nobody in your team has that name.`);
      }
      return created;
    },
    // Emptied at once, so a second Enter cannot save the note twice.
    onMutate: () => setNoteDraft(conversationId, ''),
    onSuccess: (created) => {
      patchLoaded<Note[]>(qc, ['notes', conversationId], (prev) => [
        ...prev.filter((n) => n.id !== created.id),
        created,
      ]);
      onSent();
    },
    onError: (err, v) => {
      const since = useInboxStore.getState().noteDrafts[conversationId]?.trim();
      setNoteDraft(conversationId, since ? `${v.text}\n${since}` : v.text);
      if (apiErrorStatus(err)) {
        toast.error(apiErrorMessage(err, 'The note was not saved. Try again.'));
        return;
      }
      // No answer: it may have been saved all the same.
      refetchLatest(qc, ['notes', conversationId]);
      toast.error(`No answer from ${APP_NAME}. Check that the note is not in the chat before adding it again.`);
    },
  });

  // The server decides who can be answered, so ask it again when the time is over.
  const { canReplyUntil } = conversation;
  useEffect(() => {
    if (!canReplyUntil) return;
    const end = new Date(canReplyUntil).getTime() + 1000;
    let timer: ReturnType<typeof setTimeout>;
    // In short steps, because a long timer stands still while the computer sleeps. It goes on after the end,
    // because the clock of this computer can be ahead.
    const look = (): void => {
      const left = end - Date.now();
      if (left <= 0) refetchLatest(qc, ['conversation', conversationId]);
      timer = setTimeout(look, left > 0 ? Math.min(left, 30_000) : 30_000);
    };
    look();
    return () => clearTimeout(timer);
  }, [qc, conversationId, canReplyUntil]);

  const left = (note ? MAX_NOTE : MAX_TEXT) - text.trim().length;
  const ready =
    left >= 0 &&
    (note ? !!text.trim() && !addNote.isPending : working && (!!text.trim() || !!file));

  useEffect(() => {
    // On phones this would open the keyboard over the messages.
    if (matchMedia('(min-width: 761px)').matches) input.current?.focus({ preventScroll: true });
  }, []);

  const stopped = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const gone = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(stopped.current);
      clearTimeout(gone.current);
      useInboxStore.setState({ isWriting: false });
    },
    [],
  );

  const shownFile = useRef(file);
  useEffect(() => {
    if (file && file !== shownFile.current) {
      setMode('reply'); // notes hold text only
      input.current?.focus();
    }
    shownFile.current = file;
  }, [file]);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
    // Together with the new text, before the next key press can land in the wrong place.
    if (nextCursor.current !== null) {
      el.focus();
      el.setSelectionRange(nextCursor.current, nextCursor.current);
      nextCursor.current = null;
    }
  }, [text, mode]);

  // The box is back while the keyboard was on what stood in its place.
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    if (over || !isInside || form.current?.contains(document.activeElement)) return;
    if (document.activeElement === document.body && matchMedia('(min-width: 761px)').matches) {
      input.current?.focus({ preventScroll: true });
    } else setInside(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the box comes back
  }, [over]);

  function moveCursor(to: number): void {
    setCursor(to);
    nextCursor.current = to;
  }

  function insert(piece: string): void {
    const start = input.current?.selectionStart ?? text.length;
    const end = input.current?.selectionEnd ?? text.length;
    setText(conversationId, text.slice(0, start) + piece + text.slice(end));
    moveCursor(start + piece.length);
  }

  function pickMention(person: Mentionable): void {
    const start = cursor - (query?.length ?? 0);
    const after = text.slice(cursor);
    const piece = person.name + (after.startsWith(' ') ? '' : ' ');
    setText(conversationId, text.slice(0, start) + piece + after);
    moveCursor(start + piece.length);
  }

  function submit(): void {
    const written = text.trim();
    if (isHeld) {
      setMayFinish(false); // shows why, instead of the box
      useInboxStore.setState({ isWriting: false });
      requestAnimationFrame(() => document.getElementById(CLOSED_ID)?.focus());
      return;
    }
    if (!ready) return;
    if (note) {
      addNote.mutate({ text: written });
      return;
    }
    // WhatsApp has no text on audio files, and only short text on others: send it on its own then.
    const separate = file && (file.type.startsWith('audio/') || written.length > MAX_CAPTION);
    sendMessage(qc, { conversationId, text: separate ? '' : written, file });
    if (separate && written) sendMessage(qc, { conversationId, text: written });
    setDraft(conversationId, '');
    setFile(conversationId, undefined);
    onSent();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>): void {
    // Enter also confirms a word in Chinese, Japanese and Korean keyboards.
    // Safari reports that key press as 229 after composing has ended.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (matches.length > 0) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) {
        e.preventDefault();
        setActiveMention((active + step + matches.length) % matches.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pickMention(matches[active]!);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionsClosed(true);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <>
      {note || !number ? null : !connected || outageOf(number) ? (
        <NotConnected number={number} isClosed={closed} onReconnect={onReconnect} />
      ) : (
        !over && <ReplyTime conversation={conversation} number={number} isHeld={isHeld} />
      )}
      <form
        ref={form}
        className="composer"
        data-note={note ? '' : undefined}
        onFocus={() => {
          clearTimeout(gone.current);
          setInside(true);
        }}
        onBlur={(e) => {
          if (e.target === document.activeElement) return; // only the window lost it
          // A moment later, so that nothing moves away from under a finger that presses something.
          gone.current = setTimeout(() => {
            setInside(false);
            setMayFinish(false);
          }, LEAVING_MS);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {matches.length > 0 && <MentionList people={matches} active={active} onPick={pickMention} />}
        <div className="composer-from">
          {note ? (
            <>
              <Lock className="h-[13px] w-[13px]" aria-hidden="true" />
              <b>Team note.</b>
              <span>{name} will not see this.</span>
            </>
          ) : (
            <>
              <span className="soft phone-hidden composer-lead">Replying from</span>
              {!(number && numberTail(number, numbers)) && <span className="soft phone-only">From</span>}
              <NumberTag number={number} phoneShown="wide" />
              {number?.displayPhone && (
                <span className="soft digits phone-hidden flex-none whitespace-nowrap">{formatPhone(number.displayPhone)}</span>
              )}
            </>
          )}
          <div className="segments" role="group" aria-label="Reply or team note">
            {(['reply', 'note'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => {
                  setMode(m);
                  requestAnimationFrame(() => input.current?.focus());
                }}
              >
                {m === 'reply' ? 'Reply' : 'Team note'}
              </button>
            ))}
          </div>
        </div>

        {/* Outside the box, which can go while people still choose a file. */}
        <input
          ref={picker}
          type="file"
          hidden
          accept={ACCEPTED_FILES}
          onChange={(e) => {
            attachFile(conversationId, e.target.files);
            e.target.value = ''; // so the same file can be chosen again
          }}
        />
        {over && <ReplyClosed conversation={conversation} number={number} draft={draft.trim()} />}
        {file && !note && <ChosenFile file={file} onRemove={() => setFile(conversationId, undefined)} />}

        {!over && (
          <div className="composer-write">
            {!note && (
              <IconButton label="Attach a file" onClick={() => picker.current?.click()}>
                <Plus className="h-4 w-4" />
              </IconButton>
            )}
            <textarea
              id="message-text"
              ref={input}
              rows={1}
              dir="auto"
              value={text}
              aria-label={note ? 'Team note' : `Message to ${name}`}
              placeholder={note ? 'Write a note, use @ to mention a teammate' : `Message ${name}`}
              {...(note
                ? {
                    role: 'combobox',
                    'aria-autocomplete': 'list' as const,
                    'aria-expanded': matches.length > 0,
                    'aria-controls': MENTION_LIST_ID,
                    'aria-activedescendant': matches[active] && mentionOptionId(matches[active].userId),
                  }
                : {})}
              onChange={(e) => {
                setText(conversationId, e.target.value);
                setCursor(e.target.selectionStart);
                setMentionsClosed(false);
                setActiveMention(0);
                if (!note && e.target.value.trim()) signalTyping(conversationId);
              }}
              onSelect={(e) => setCursor(e.currentTarget.selectionStart)}
              onFocus={() => {
                clearTimeout(stopped.current);
                useInboxStore.setState({ isWriting: true });
              }}
              onBlur={() => {
                stopped.current = setTimeout(() => useInboxStore.setState({ isWriting: false }), LEAVING_MS);
              }}
              onKeyDown={onKeyDown}
              onPaste={(e) => {
                // Copied text can come with a picture of itself; then the text is what was meant.
                const { files, types } = e.clipboardData;
                if (note || files.length === 0 || types.includes('text/plain')) return;
                e.preventDefault();
                attachFile(conversationId, files);
              }}
            />
            {left <= COUNT_FROM && (
              <span className="composer-left" data-over={left < 0 ? '' : undefined} role="status">
                {left < 0 ? `${-left} too many` : `${left} left`}
              </span>
            )}
            {!note && <SavedRepliesMenu onPick={insert} />}
            <EmojiMenu onPick={insert} />
            <button
              type="submit"
              className="send"
              data-off={working || note ? undefined : ''}
              disabled={!ready}
              aria-label={label}
              title={label}
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2.6} />
            </button>
          </div>
        )}
      </form>
    </>
  );
}

function ChosenFile({ file, onRemove }: { file: File; onRemove: () => void }): JSX.Element {
  const url = useObjectUrl(file.type.startsWith('image/') ? file : undefined);
  return (
    <div className="composer-file">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" />
      ) : (
        <span>
          <FileText className="h-5 w-5" aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="cut font-medium">{file.name}</span>
        <span className="soft digits text-[11px]">{fileSize(file.size)}</span>
      </span>
      <IconButton label="Remove file" onClick={onRemove}>
        <X className="h-4 w-4" />
      </IconButton>
    </div>
  );
}

/** On a phone a notice above the reply box is one line while somebody writes, and opens when pressed. */
function useFolded(): { isFolded: boolean; unfold: () => void } {
  const hasLittleRoom = useMedia(LITTLE_ROOM);
  const isWriting = useInboxStore((s) => s.isWriting);
  const [isOpen, setOpen] = useState(false);
  useEffect(() => {
    if (!isWriting) setOpen(false);
  }, [isWriting]);
  return { isFolded: hasLittleRoom && isWriting && !isOpen, unfold: () => setOpen(true) };
}

function NoticeLine({ isBad = false, text, onOpen }: { isBad?: boolean; text: ShortText; onOpen: () => void }): JSX.Element {
  const Icon = isBad ? TriangleAlert : Clock;
  return (
    <button
      type="button"
      className="notice-line"
      data-bad={isBad ? '' : undefined}
      aria-expanded={false}
      onMouseDown={(e) => e.preventDefault()} // the cursor stays in the reply box
      onClick={onOpen}
    >
      <Icon aria-hidden="true" />
      <ShortLine text={text} />
      <ChevronUp aria-hidden="true" />
    </button>
  );
}

/** How long people can still answer, once that is little, or that it ended while this person was writing. */
function ReplyTime({ conversation, number, isHeld }: { conversation: Conversation; number: WhatsAppNumber; isHeld: boolean }): JSX.Element | null {
  const reader = useReader()(number);
  const { isFolded, unfold } = useFolded();
  const customer = firstName(contactName(conversation.contact));
  if (isHeld) {
    const { title, text } = heldWords(conversation.replyBlock, customer, number, reader);
    if (isFolded) return <NoticeLine text={['', title]} onOpen={unfold} />;
    return (
      <div className="notice" data-above role="status">
        <Clock aria-hidden="true" />
        <p>
          <b>{title}</b>
          {text}
        </p>
      </div>
    );
  }
  const left = timeLeft(conversation, reader.now);
  if (!left) return null;
  if (isFolded) return <NoticeLine text={['', `${leftTime(left)} left to answer`]} onOpen={unfold} />;
  return (
    <p className="time-left">
      <Clock aria-hidden="true" />
      <b>{leftTime(left)}</b> left to write in your own words. {laterWords(customer, number, reader)}
    </p>
  );
}

/** Why nobody can send, or why an answer may not arrive, above the reply box. On a phone it is one line while somebody writes, which opens. */
function NotConnected({
  number,
  isClosed,
  onReconnect,
}: {
  number: WhatsAppNumber;
  /** Nobody can answer this chat from here, whatever the number does. */
  isClosed: boolean;
  onReconnect: () => void;
}): JSX.Element {
  const reader = useReader()(number);
  const canFix = useCanFix()(number);
  const { ask, isAsking } = useNumberProblem();
  const { isFolded, unfold } = useFolded();
  const setTesting = useUiStore((s) => s.setTesting);

  const outage = outageOf(number);
  const testFirst = testComesFirst(number, reader);
  const test = isDoubted(outage) && (
    <button type="button" className="pill" data-quiet={testFirst ? undefined : ''} onClick={() => setTesting(number.id)}>
      {testLabel(number, reader)}
    </button>
  );
  const sending = isClosed
    ? ''
    : canSend(number)
      ? 'You can still send, but an answer may not reach you.'
      : 'Your text is kept.';
  const title = outage
    ? lostTitle(number, outage, reader)
    : `${reader.name} is ${number.isActive ? 'not connected' : 'turned off'}`;
  // Its phone goes on without us, so the team must know that this list is no longer complete.
  const onPhoneOnly = number.isActive && !!number.phoneApp;
  const text = outage
    ? [lostMeaning(number, outage, reader), whoActs(outage, reader), sending].filter(Boolean).join(' ')
    : `${
        onPhoneOnly
          ? 'New messages are only on the phone, and you can’t send from here. What you write stays in the box.'
          : 'You can’t send from it right now. What you write stays in the box.'
      }${reader.isManager ? '' : ` Ask an admin to ${number.isActive ? 'reconnect it' : 'turn it on'}.`}`;

  function askThem(): void {
    ask(number);
    focusChat(); // the button goes
  }

  if (isFolded) {
    return <NoticeLine isBad text={number.isActive ? lostShort(number, reader) : [reader.name, ' is turned off']} onOpen={unfold} />;
  }
  return (
    <div className="notice" data-bad data-wraps role="alert">
      <TriangleAlert aria-hidden="true" />
      <p>
        <b>{title}</b>
        {text}
      </p>
      {testFirst && test}
      {canFix && (
        <button type="button" className="pill" data-quiet={testFirst ? '' : undefined} onClick={onReconnect}>
          {fixLabel(number)}
        </button>
      )}
      {outage?.canAsk && !reader.isManager && (
        <button type="button" className="pill" disabled={isAsking} onClick={askThem}>
          Ask them to look
        </button>
      )}
      {!testFirst && test}
    </div>
  );
}

/** Instead of the reply box: WhatsApp would refuse a reply from here until the customer writes again. */
function ReplyClosed({ conversation, number, draft }: { conversation: Conversation; number: WhatsAppNumber; draft: string }): JSX.Element {
  const reader = useReader()(number);
  const name = firstName(contactName(conversation.contact));
  const { title, text } = replyClosed(conversation.replyBlock, name, formatPhone(conversation.contact.waId), number, reader);
  return (
    <>
      <div className="reply-closed" role="status">
        <b id={CLOSED_ID} tabIndex={-1}>
          {title}
        </b>
        <p>{text}</p>
      </div>
      {draft && (
        <div className="kept">
          <span dir="auto">
            We keep what you wrote until {name} writes: “{draft}”
          </span>
          <button type="button" onClick={() => void copy(draft)}>
            Copy
          </button>
        </div>
      )}
    </>
  );
}

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Text copied');
  } catch {
    toast.error('The browser did not allow copying. Select the text and copy it yourself.');
  }
}
