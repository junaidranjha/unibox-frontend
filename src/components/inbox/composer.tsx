'use client';

import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, ChevronUp, FileText, Lock, Plus, TriangleAlert, X } from 'lucide-react';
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
  replyClosed,
  testComesFirst,
  testLabel,
  whoActs,
} from '@/lib/number-problems';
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
  const isWriting = useInboxStore((s) => s.isWriting);
  // It can close while somebody writes. The text stays to finish and copy, for the phone it is sent from.
  // Only here: just after opening a chat, isWriting can still be about the one before.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (note) wasOpen.current = false;
    else if (working) wasOpen.current = true;
  }, [note, working]);
  const keepsText = closed && (!!draft.trim() || (isWriting && wasOpen.current));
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
    const wait = Math.max(0, new Date(canReplyUntil).getTime() - Date.now()) + 1000;
    const timer = setTimeout(() => refetchLatest(qc, ['conversation', conversationId]), wait);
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
  useEffect(
    () => () => {
      clearTimeout(stopped.current);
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
      {!note && number && (!connected || outageOf(number)) && (
        <NotConnected number={number} isClosed={closed} onReconnect={onReconnect} />
      )}
      <form
        className="composer"
        data-note={note ? '' : undefined}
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

        {closed && <ReplyClosed conversation={conversation} number={number} hasUnsent={!!draft.trim() || !!file} />}
        {file && !note && <ChosenFile file={file} onRemove={() => setFile(conversationId, undefined)} />}

        {(!closed || keepsText) && (
          <div className="composer-write">
            {!note && !closed && (
              <>
                <IconButton label="Attach a file" onClick={() => picker.current?.click()}>
                  <Plus className="h-4 w-4" />
                </IconButton>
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
              </>
            )}
            <textarea
              id="message-text"
              ref={input}
              rows={1}
              dir="auto"
              value={text}
              aria-label={note ? 'Team note' : closed ? 'What you had not sent' : `Message to ${name}`}
              placeholder={
                note ? 'Write a note, use @ to mention a teammate' : closed ? 'What you had not sent' : `Message ${name}`
              }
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
                // A moment later, so that nothing moves away from under a finger that presses something.
                stopped.current = setTimeout(() => useInboxStore.setState({ isWriting: false }), 160);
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
            {closed ? (
              <button type="button" className="pill mb-0.5" disabled={!text.trim()} onClick={() => void copy(text.trim())}>
                Copy
              </button>
            ) : (
              <>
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
              </>
            )}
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
  const hasLittleRoom = useMedia(LITTLE_ROOM);
  const isWriting = useInboxStore((s) => s.isWriting);
  const setTesting = useUiStore((s) => s.setTesting);
  const [isOpen, setOpen] = useState(false);
  useEffect(() => {
    if (!isWriting) setOpen(false);
  }, [isWriting]);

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

  if (hasLittleRoom && isWriting && !isOpen) {
    return (
      <button
        type="button"
        className="notice-line"
        data-bad=""
        aria-expanded={false}
        onMouseDown={(e) => e.preventDefault()} // the cursor stays in the reply box
        onClick={() => setOpen(true)}
      >
        <TriangleAlert aria-hidden="true" />
        <ShortLine text={number.isActive ? lostShort(number, reader) : [reader.name, ' is turned off']} />
        <ChevronUp aria-hidden="true" />
      </button>
    );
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
function ReplyClosed({ conversation, number, hasUnsent }: { conversation: Conversation; number: WhatsAppNumber; hasUnsent: boolean }): JSX.Element {
  const reader = useReader()(number);
  const name = firstName(contactName(conversation.contact));
  const { title, text } = replyClosed(conversation.replyBlock, name, number, reader);
  const hasLittleRoom = useMedia(LITTLE_ROOM);
  const isWriting = useInboxStore((s) => s.isWriting);
  return (
    <div className="reply-closed" role="status">
      <b>{title}</b>
      {!(hasLittleRoom && isWriting) && (
        <p>
          {text}
          {hasUnsent && ' What you had not sent is kept.'}
        </p>
      )}
    </div>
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
