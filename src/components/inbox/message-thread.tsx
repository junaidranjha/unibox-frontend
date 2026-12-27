'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, ArrowDown, Check, ChevronDown, ChevronLeft, PanelRight, RotateCcw, UserCheck, UserPen, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ReconnectDialog } from '@/components/numbers/reconnect-dialog';
import { IconButton } from '@/components/ui/icon-button';
import { colorOf, NumberTag } from '@/components/ui/number-mark';
import { PersonAvatar } from '@/components/ui/person-avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { refetchLatest } from '@/lib/api/cache';
import { patchConversation, refetchLists } from '@/lib/api/conversations';
import { conversationsApi } from '@/lib/api/endpoints';
import { apiErrorMessage, apiErrorStatus, loadProblem } from '@/lib/api/errors';
import { resolveMediaUrl } from '@/lib/api/media';
import { fetchLatest, fetchMessage, findMessage, loadBackTo, loadOlder, messagesKey } from '@/lib/api/messages';
import { copyText } from '@/lib/copy';
import { clockTime, contactName, dayTitle, firstName, isUnnamed } from '@/lib/format';
import { useApprovedFor } from '@/lib/hooks/use-approved';
import { useConversationActions } from '@/lib/hooks/use-conversation-actions';
import { useFileDrop } from '@/lib/hooks/use-file-drop';
import { useFocusWhenLost } from '@/lib/hooks/use-focus-when-lost';
import { useLongPress } from '@/lib/hooks/use-long-press';
import { useMessageTools } from '@/lib/hooks/use-message-tools';
import { useIsAlone } from '@/lib/hooks/use-number-problems';
import { useCounts, useNumbers } from '@/lib/hooks/use-inbox-data';
import { useNow } from '@/lib/hooks/use-now';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { useUiStore } from '@/lib/stores/ui.store';
import { forgetUnsent, JOINING, loadChat, unsentIn, useIsJoining } from '@/lib/joined';
import { numberName } from '@/lib/number-name';
import { canSend, gapEvent, whyNotSent } from '@/lib/number-problems';
import { isBack, whenText } from '@/lib/reminder';
import { buildTimeline, type ShownMessage } from '@/lib/timeline';
import { attachFile } from '@/lib/upload';
import { formatPhone } from '@/lib/utils';
import { givenToast } from '@/lib/undo';
import { isColleaguesMark } from '@/lib/unread';
import type { ChatEvent, Conversation, ConversationAssignmentInfo } from '@/types/api';
import { AssignmentControl } from './assignment-control';
import { Composer, focusChat } from './composer';
import { isManager, OpenChatMenu } from './conversation-menu';
import { DetailsPanel } from './details-panel';
import { ApprovedPreview } from './approved-box';
import { AskPreview, NumberHidden } from './hidden-number';
import { CallEvent, MessageBubble, TeamNote } from './message-bubble';
import { bubbleOf, MessageMenu, quoteMessage, type MessageMenuAt } from './message-menu';

/** This close to the end counts as reading the newest messages. */
const NEAR_END = 80;
const LOAD_OLDER_AT = 400;
const TOOLBAR = 52;
/** How long the message that was jumped to stands out. */
const FOUND_MS = 1900;
const TEXT_FIELD = 'input, textarea';

export function MessageThread({ conversationId }: { conversationId: string }): JSX.Element {
  const [reconnecting, setReconnecting] = useState(false);
  const focusIfLost = useFocusWhenLost(() => {
    useInboxStore.setState({ isWriting: false }); // a box that is gone cannot say so
    focusChat();
  });
  const detailsOpen = useUiStore((s) => s.details);
  const numbers = useNumbers();
  const qc = useQueryClient();

  const conv = useQuery({
    queryKey: ['conversation', conversationId],
    queryFn: () => loadChat(qc, conversationId),
  });
  const related = useQuery({
    queryKey: ['related', conversationId],
    queryFn: () => conversationsApi.related(conversationId),
    staleTime: 60_000,
  });
  useMarkRead(conv.data, conv.isFetchedAfterMount);
  const number = numbers.data?.find((n) => n.id === conv.data?.whatsappNumberId);
  // The reply box can go while the cursor stands in it, such as when the number works again but this chat is closed.
  const works = canSend(number);
  const canReply = conv.data?.canReply;
  useEffect(() => {
    if (useInboxStore.getState().isWriting) focusIfLost();
  }, [works, canReply, focusIfLost]);
  const isJoinedAway = useInboxStore((s) => s.joinedAway.includes(conversationId));
  const isJoining = useIsJoining(conversationId);
  const drop = useFileDrop((files) => {
    if (conv.data?.status === 'RESOLVED') toast.message('Reopen this chat to send a file.');
    else attachFile(conversationId, files);
  });

  // A failed refetch keeps the old data, which must not stay on screen once access is lost.
  const lostAccess = [403, 404].includes(apiErrorStatus(conv.error) ?? 0);
  if (isJoinedAway || lostAccess) return <LostChat id={conversationId} isJoined={isJoinedAway} />;
  if (conv.isPending) return <LoadingChat />;
  if (!conv.data) {
    return (
      <section className="chat items-center justify-center">
        <div className="nothing" role="alert">
          <b>This chat did not load</b>
          {loadProblem(conv.error)}
          <button type="button" className="pill" onClick={() => void conv.refetch()}>
            Try again
          </button>
        </div>
      </section>
    );
  }

  return (
    <>
      <section
        className="chat"
        data-color={colorOf(number)}
        aria-label={`Chat with ${contactName(conv.data.contact)}`}
        {...drop.handlers}
      >
        <Toolbar key={conversationId} conversation={conv.data} related={related.data ?? []} />
        <Messages conversation={conv.data} onReconnect={() => setReconnecting(true)} />
        {drop.dropping && <div className="drop-zone">Drop a file to add it to your reply</div>}
      </section>
      {detailsOpen &&
        (isJoining ? (
          <aside className="details thin-scroll" aria-label="Customer details" aria-busy="true">
            <p className="explain">{JOINING}</p>
          </aside>
        ) : (
          <DetailsPanel key={conversationId} conversation={conv.data} related={related.data ?? []} />
        ))}
      {reconnecting && number && (
        <ReconnectDialog
          number={number}
          onClose={() => {
            setReconnecting(false);
            focusIfLost(); // its button is gone when it worked
          }}
        />
      )}
    </>
  );
}

/** A chat that this person can no longer see. What they had not sent stays here to be copied, and never goes out. */
function LostChat({ id, isJoined }: { id: string; isJoined: boolean }): JSX.Element {
  const inbox = useInboxStore();
  const { text, fileNames } = unsentIn(inbox, id);
  const title = useRef<HTMLElement>(null);
  useEffect(() => title.current?.focus(), []); // the reply box is gone
  return (
    <section className="chat items-center justify-center" aria-label="Chat">
      <div className="nothing" role="alert">
        <b ref={title} tabIndex={-1} className="outline-none">
          {isJoined ? 'This chat was joined with an older one' : 'This chat is not available to you'}
        </b>
        {isJoined && 'It is the same customer, and a colleague has the chat now. '}
        Choose another chat from the list.
        {(text || fileNames.length > 0) && (
          <div className="unsent">
            <b>You had not sent this</b>
            {text && (
              <p dir="auto" className="thin-scroll">
                {text}
              </p>
            )}
            {fileNames.map((name) => (
              <p key={name}>{name}</p>
            ))}
            <div>
              {text && (
                <button type="button" className="pill" onClick={() => void copyText(text)}>
                  Copy text
                </button>
              )}
              <button
                type="button"
                className="pill"
                onClick={() => {
                  forgetUnsent(id);
                  title.current?.focus();
                }}
              >
                Discard
              </button>
            </div>
          </div>
        )}
        <button type="button" className="pill phone-only" onClick={() => inbox.setSelected(null)}>
          Back to chats
        </button>
      </div>
    </section>
  );
}

/** Clear "unread" for the team, and this person's own mark and what is new to them, while this person is really looking at the chat. */
function useMarkRead(conversation: Conversation | undefined, isFresh: boolean): void {
  const qc = useQueryClient();
  const mentioned = useCounts()?.mentions.includes(conversation?.id ?? '') ?? false;
  const [looking, setLooking] = useState(true);
  const id = conversation?.id;
  const unread = conversation?.unreadCount ?? 0;
  const viewerId = useAuthStore((s) => s.user?.id);
  const assignment = conversation?.assignment;
  const isNew = !!assignment?.isNew && assignment.userId === viewerId;
  const cameBack = isBack(conversation, viewerId);
  // Opening the chat, or coming back to it, clears one's own mark. One that appears while they look at the
  // chat was set in another window, and stays.
  const clearsMark = useRef(true);
  useEffect(() => {
    clearsMark.current = true;
  }, [id]);
  const isMarked = !!conversation?.unreadMark && !isColleaguesMark(conversation, viewerId);

  useEffect(() => {
    const check = (): void => setLooking(document.visibilityState === 'visible' && document.hasFocus());
    check();
    const events: [EventTarget, string][] = [
      [window, 'focus'],
      [window, 'blur'],
      [document, 'visibilitychange'],
    ];
    events.forEach(([target, name]) => target.addEventListener(name, check));
    return () => events.forEach(([target, name]) => target.removeEventListener(name, check));
  }, []);

  useEffect(() => {
    if (!looking) clearsMark.current = true;
    else if (id && isFresh && !isMarked) clearsMark.current = false;
  }, [id, looking, isFresh, isMarked]);

  useEffect(() => {
    const unmarks = isMarked && clearsMark.current;
    if (!id || !looking || (unread === 0 && !mentioned && !isNew && !cameBack && !unmarks)) return;
    toast.dismiss(givenToast(id));
    conversationsApi
      .markRead(id)
      .then(() =>
        patchConversation(qc, id, {
          unreadCount: 0,
          ...(isMarked && { unreadMark: null }),
          ...(isNew && { assignment: { ...assignment, isNew: false } }),
          ...(cameBack && { reminder: null }),
        }),
      )
      .catch(() => undefined) // tried again when something new arrives
      .finally(() => refetchLists(qc));
    // `assignment` only matters while `isNew`, and then changes with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, looking, unread, mentioned, isNew, cameBack, isMarked, qc]);
}

function Toolbar({
  conversation,
  related,
}: {
  conversation: Conversation;
  related: Conversation[];
}): JSX.Element {
  const { contact, status } = conversation;
  const isJoining = useIsJoining(conversation.id);
  const numbers = useNumbers();
  const setSelected = useInboxStore((s) => s.setSelected);
  const { details, toggle } = useUiStore();
  const { setStatus } = useConversationActions();
  const name = contactName(contact);
  const resolved = status === 'RESOLVED';
  const number = numbers.data?.find((n) => n.id === conversation.whatsappNumberId);
  const other = related[0];
  const otherNumber = other && numbers.data?.find((n) => n.id === other.whatsappNumberId);

  return (
    <header className="toolbar chat-toolbar">
      <IconButton label="Back to chats" className="phone-only" onClick={() => setSelected(null)}>
        <ChevronLeft className="h-5 w-5" />
      </IconButton>
      <PersonAvatar name={name} size="s" />
      <div className="min-w-0 flex-1 leading-tight">
        <h2 className="cut text-sm font-bold" title={name}>
          <bdi>{name}</bdi>
        </h2>
        <div className="flex whitespace-nowrap text-[11px]">
          {isJoining ? (
            <span className="soft cut" role="status">
              {JOINING}
            </span>
          ) : contact.hidden ? (
            <NumberHidden conversation={conversation} number={number} />
          ) : (
            <span className="soft digits">{isUnnamed(contact) ? 'No name yet' : formatPhone(contact.waId)}</span>
          )}
          {otherNumber && (
            <button
              type="button"
              className="also-on phone-hidden"
              title={`Open ${firstName(name)}’s chat on ${numberName(otherNumber, numbers.data)}`}
              onClick={() => setSelected(other.id)}
            >
              <span className="soft">Also on</span>
              <NumberTag number={otherNumber} />
            </button>
          )}
        </div>
      </div>
      {!isJoining && (
        <>
          <AssignmentControl conversation={conversation} />
          <button
            type="button"
            className="pill"
            aria-label={resolved ? 'Reopen' : 'Resolve'}
            onClick={() => setStatus(conversation, resolved ? 'OPEN' : 'RESOLVED')}
          >
            {resolved ? <RotateCcw /> : <Check />}
            <span className="phone-hidden">{resolved ? 'Reopen' : 'Resolve'}</span>
          </button>
          <OpenChatMenu conversation={conversation} />
        </>
      )}
      <IconButton
        label="Customer details"
        className="phone-hidden"
        data-toggles="details"
        aria-pressed={details}
        onClick={() => toggle('details')}
      >
        <PanelRight className="h-4 w-4" />
      </IconButton>
    </header>
  );
}

function Messages({
  conversation,
  onReconnect,
}: {
  conversation: Conversation;
  onReconnect: () => void;
}): JSX.Element {
  const { id: conversationId } = conversation;
  const qc = useQueryClient();
  const now = useNow();
  const viewer = useAuthStore((s) => s.user);
  const numbers = useNumbers().data;
  const number = numbers?.find((n) => n.id === conversation.whatsappNumberId);
  const allOutgoing = useInboxStore((s) => s.outbox);
  const typing = useInboxStore((s) => s.typing[conversationId]);
  const ask = useInboxStore((s) => (s.isAsking ? s.asks[conversationId] : undefined));
  const isAsking = ask !== undefined;
  const isFilling = useInboxStore((s) => s.isFilling);
  const usable = useApprovedFor(conversation, number).data;
  const approved = conversation.canReply || conversation.status === 'RESOLVED' ? undefined : usable;

  const messages = useQuery({
    queryKey: messagesKey(conversationId),
    queryFn: () => fetchLatest(qc, conversationId),
  });
  const notes = useQuery({
    queryKey: ['notes', conversationId],
    queryFn: () => conversationsApi.notes(conversationId),
  });
  const gaps = useQuery({
    queryKey: ['gaps', conversationId],
    queryFn: () => conversationsApi.gaps(conversationId),
  });
  const { lastEventId = null, reminder } = conversation;
  const events = useQuery({
    // There is a new one only when the customer changed or a reminder ended.
    queryKey: ['events', conversationId, lastEventId, reminder ? `${reminder.setAt} ${reminder.returnedAt ?? ''}` : ''],
    queryFn: () => conversationsApi.events(conversationId),
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
  // The messages of another chat may have come in between those that are loaded.
  const knownEvent = useRef(lastEventId);
  useEffect(() => {
    if (knownEvent.current === lastEventId) return;
    knownEvent.current = lastEventId;
    void qc.resetQueries({ queryKey: messagesKey(conversationId) });
    refetchLatest(qc, ['notes', conversationId]);
  }, [qc, conversationId, lastEventId]);
  const mentionable = useQuery({
    queryKey: ['mentionable', conversationId],
    queryFn: () => conversationsApi.mentionable(conversationId),
    enabled: !!notes.data?.length,
  });
  const people = useMemo(
    () => [
      ...(mentionable.data ?? []),
      ...(viewer ? [{ userId: viewer.id, name: viewer.name }] : []),
    ],
    [mentionable.data, viewer],
  );

  const customer = contactName(conversation.contact);
  const ownName = number ? numberName(number, numbers) : 'WhatsApp';
  const mayAssign = isManager(viewer);
  const isReachable = conversation.contact.hidden?.tail !== '';
  const names = useMemo(
    () => ({ customer: firstName(customer), number: ownName, isManager: mayAssign, isReachable }),
    [customer, ownName, mayAssign, isReachable],
  );
  const items = useMemo(
    () =>
      buildTimeline({
        messages: messages.data?.items ?? [],
        hasOlder: messages.data?.hasOlder ?? false,
        notes: notes.data ?? [],
        outbox: allOutgoing.filter((m) => m.conversationId === conversationId),
        gaps: gaps.data ?? [],
        events: events.data ?? [],
        assignment: conversation.assignment,
        userId: viewer?.id,
        names,
      }),
    [messages.data, notes.data, gaps.data, events.data, allOutgoing, conversationId, conversation.assignment, viewer?.id, names],
  );

  // ---------- scrolling ----------

  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const lastTop = useRef(0);
  /** The first message on screen, and how far it is from the top. */
  const reading = useRef<{ row: HTMLElement; gap: number } | null>(null);
  const lastSeen = useRef('');
  const [announced, setAnnounced] = useState('');
  const [hasNew, setHasNew] = useState(false);
  /** Jumped to an earlier message, so the way back is shown. */
  const [isAway, setAway] = useState(false);
  const [older, setOlder] = useState<'idle' | 'loading' | 'failed'>('idle');

  // Joined to another chat: this one goes on there, with its reply box, and everything else begins anew.
  const lastChat = useRef(conversationId);
  useLayoutEffect(() => {
    if (lastChat.current === conversationId) return;
    lastChat.current = conversationId;
    knownEvent.current = lastEventId;
    atEnd.current = true;
    reading.current = null;
    lastSeen.current = '';
    setAnnounced('');
    setHasNew(false);
    setAway(false);
    setOlder('idle');
    setMenu(null);
    setOpening(null);
  }, [conversationId, lastEventId]);

  /** After anything changed size: stay at the end, or keep what the person is reading in place. */
  const settle = useCallback((): void => {
    const el = scroller.current;
    if (!el) return;
    if (atEnd.current) el.scrollTop = el.scrollHeight;
    else if (reading.current?.row.isConnected) {
      el.scrollTop = reading.current.row.offsetTop + el.offsetTop - reading.current.gap;
    }
    lastTop.current = el.scrollTop;
  }, []);

  const toEnd = useCallback((): void => {
    atEnd.current = true;
    settle();
    setHasNew(false);
    setAway(false);
  }, [settle]);

  useEffect(() => {
    if (isAsking || isFilling) toEnd(); // to what will be sent
  }, [isAsking, isFilling, toEnd]);

  const lastItem = items[items.length - 1];
  const loaded = !!messages.data;
  useLayoutEffect(() => {
    settle();
    if (!loaded) return;
    const before = lastSeen.current;
    lastSeen.current = lastItem?.key ?? '';
    if (!before || !lastItem || lastItem.key === before) return;
    if (!atEnd.current && !['given', 'gap', 'back', 'happened'].includes(lastItem.kind)) setHasNew(true);
    if (lastItem.kind === 'message' && lastItem.message.direction === 'INBOUND') {
      setAnnounced(`${customer}: ${lastItem.message.text ?? lastItem.message.label ?? 'New message'}`);
    }
  }, [items, lastItem, loaded, customer, settle]);

  // Pictures load after their message, and the reply box grows while writing.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !content.current) return;
    const watcher = new ResizeObserver(settle);
    watcher.observe(content.current);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [settle]);

  const loadMore = useCallback(async (): Promise<void> => {
    setOlder('loading');
    try {
      await loadOlder(qc, conversationId);
      setOlder('idle');
    } catch {
      setOlder('failed');
    }
  }, [qc, conversationId]);

  function onScroll(): void {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END;
    // A picture that just loaded also moves the end away. Only scrolling up is a decision to leave.
    atEnd.current = near || (atEnd.current && el.scrollTop >= lastTop.current);
    // After our own scrolling in `settle` the place they read is still the one from before.
    const isTheirs = el.scrollTop !== lastTop.current || !reading.current?.row.isConnected;
    lastTop.current = el.scrollTop;
    if (atEnd.current) {
      setHasNew(false);
      setAway(false);
    } else if (isTheirs) reading.current = firstOnScreen(el, content.current);
    if (el.scrollTop < LOAD_OLDER_AT && messages.data?.hasOlder && older === 'idle') void loadMore();
  }

  const getNewMediaUrl = useCallback(
    async (messageId: string): Promise<string | null> => {
      const url = (await fetchMessage(qc, conversationId, messageId))?.mediaUrl;
      return url ? resolveMediaUrl(url) : null;
    },
    [qc, conversationId],
  );

  // ---------- one message ----------

  const toolsOf = useMessageTools(conversation, number, now);
  const isAlone = useIsAlone();
  const shown = useMemo(() => items.flatMap((i) => (i.kind === 'message' ? [i.message] : [])), [items]);
  const [focusedId, setFocusedId] = useState('');
  const tabStop = shown.some((m) => m.id === focusedId) ? focusedId : shown.at(-1)?.id;
  const [menu, setMenu] = useState<MessageMenuAt | null>(null);
  const menuFor = menu && shown.find((m) => m.id === menu.messageId);
  const menuTools = menuFor && toolsOf?.(menuFor);
  const why = !canSend(number)
    ? `You can reply and react again when ${ownName} is connected.`
    : !conversation.canReply
      ? `Replies to one message and reactions work again when ${firstName(customer)} writes.`
      : null;

  const showOriginal = useCallback((id: string): void => {
    const el = scroller.current;
    const row = bubbleOf(id);
    if (!el || !row) return;
    el.scrollTop = row.offsetTop - Math.max(TOOLBAR + 20, (el.clientHeight - row.offsetHeight) / 2);
    lastTop.current = el.scrollTop;
    atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END;
    reading.current = { row, gap: row.offsetTop - el.scrollTop };
    setAway(!atEnd.current);
    row.dataset.found = '';
    setTimeout(() => delete row.dataset.found, FOUND_MS);
    row.focus({ preventScroll: true });
  }, []);

  /** The original of a quote that is still loading. The last one that was pressed counts. */
  const [opening, setOpening] = useState<{ quotedBy: string; id: string } | null>(null);
  const jump = useCallback(
    async (id: string, quotedBy: string): Promise<void> => {
      if (findMessage(qc, conversationId, id)) {
        setOpening(null);
        showOriginal(id);
        return;
      }
      const wanted = { quotedBy, id };
      // On a phone the cursor stays in the reply box when a quote is pressed. Later that would mean “writing”.
      if (document.activeElement?.matches(TEXT_FIELD)) bubbleOf(quotedBy)?.focus({ preventScroll: true });
      setOpening(wanted);
      try {
        await loadBackTo(qc, conversationId, id);
        if (!findMessage(qc, conversationId, id)) throw new Error('Reloaded meanwhile');
      } catch (err) {
        setOpening((now) => (now === wanted ? null : now));
        toast.error(
          apiErrorStatus(err) === 404
            ? 'The original message is no longer available.'
            : `The original message did not load. ${apiErrorMessage(err, 'Check your connection.', 'Try again in a moment.')}`,
        );
      }
    },
    [qc, conversationId, showOriginal],
  );
  useLayoutEffect(() => {
    if (!opening || !items.some((i) => 'message' in i && i.message.id === opening.id)) return;
    setOpening(null);
    // It can have loaded for a while. Whoever writes, or opened something else, is not taken away from it.
    const at = document.activeElement;
    if (!at || at === document.body || scroller.current?.contains(at)) showOriginal(opening.id);
  }, [items, opening, showOriginal]);

  /** At a point, or below the button that was pressed. */
  function openMenu(
    message: ShownMessage | undefined,
    from: HTMLElement | { x: number; y: number },
    isReact: boolean,
    byKeyboard: boolean,
  ): void {
    const tools = message && toolsOf?.(message);
    if (!tools || message.deleted || !(message.text || message.quote?.message || tools.canQuote || tools.canReact || why)) return;
    const box = from instanceof HTMLElement ? from.getBoundingClientRect() : { ...from, height: 0 };
    setMenu({ messageId: message.id, isReact, byKeyboard, x: box.x, y: box.y, height: box.height });
  }
  const messageAt = (target: EventTarget): ShownMessage | undefined => {
    const id = (target as HTMLElement).closest<HTMLElement>('.bubble[data-message]')?.dataset.message;
    return shown.find((m) => m.id === id);
  };

  const { wasPressed, ...press } = useLongPress((target, at) => openMenu(messageAt(target), at, false, false));

  // Safari selects the word under a right-click before it says so. What counts is what was selected before.
  const selectedBefore = useRef<string | null>(null);

  function onContextMenu(e: React.MouseEvent): void {
    const message = messageAt(e.target);
    const selected = selectedBefore.current ?? getSelection()?.toString();
    // The browser's own menu has what a link and selected words need.
    if (!toolsOf || !message || (e.target as HTMLElement).closest('a') || selected) return;
    e.preventDefault();
    getSelection()?.removeAllRanges();
    if (wasPressed()) return; // and has its menu already
    // From the keyboard there is no pointer position.
    if (e.clientX || e.clientY) openMenu(message, { x: e.clientX, y: e.clientY }, false, false);
    else openAtBubble(message);
  }

  function openAtBubble(message: ShownMessage): void {
    const box = bubbleOf(message.id)!.getBoundingClientRect();
    openMenu(message, { x: box.left + 12, y: Math.min(box.bottom, innerHeight - 60) }, false, true);
  }

  function onKeyDown(e: React.KeyboardEvent): void {
    const at = e.target as HTMLElement;
    const message = toolsOf && at.matches('.bubble[data-message]') ? messageAt(at) : undefined;
    if (!message || e.metaKey || e.ctrlKey || e.altKey) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      const next = shown[shown.indexOf(message) + step];
      const row = next && bubbleOf(next.id);
      if (!row) return;
      row.focus({ preventScroll: true });
      keepInView(scroller.current!, row);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openAtBubble(message);
    } else if (e.key.toLowerCase() === 'r' && !e.shiftKey && toolsOf!(message).canQuote) {
      e.preventDefault(); // else the letter lands in the reply box
      quoteMessage(message);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      focusChat();
    }
  }

  const canChoose = !!approved && !approved.limitReached && approved.messages.some((m) => !m.block);
  const blocked = canSend(number)
    ? conversation.canReply || canChoose
      ? null
      : conversation.replyBlock === 'TOO_LATE'
        ? `You can answer again when ${firstName(customer)} writes.`
        : `You can answer when ${firstName(customer)} writes${['NOT_SINCE', 'REFUSED'].includes(conversation.replyBlock ?? '') ? ' again' : ''}.`
    : number
      ? number.isActive
        ? whyNotSent(number, numberName(number, numbers), isManager(viewer))
        : `${numberName(number, numbers)} is turned off.`
      : null;

  return (
    <>
      <div className="relative flex min-h-0 flex-1">
        <div
          ref={scroller}
          className="messages thin-scroll"
          tabIndex={0}
          role="log"
          // New messages are read out below. Here, everything that loads would be.
          aria-live="off"
          aria-label="Messages"
          aria-busy={messages.isPending}
          onScroll={onScroll}
          onKeyDown={onKeyDown}
          onFocus={(e) => {
            const id = messageAt(e.target)?.id;
            if (id) setFocusedId(id);
          }}
          onContextMenu={onContextMenu}
          onPointerDownCapture={() => (selectedBefore.current = getSelection()?.toString() ?? '')}
          onPointerUpCapture={() => (selectedBefore.current = null)}
          onPointerCancelCapture={() => (selectedBefore.current = null)}
          {...press}
        >
          <div ref={content} className="messages-inner">
            {messages.isPending && <LoadingMessages />}
            {messages.isError && !messages.data && (
              <div className="nothing" role="alert">
                <b>Messages did not load</b>
                {loadProblem(messages.error)}
                <button type="button" className="pill" onClick={() => void messages.refetch()}>
                  Try again
                </button>
              </div>
            )}
            {messages.data?.hasOlder && (
              <div className="day">
                {older === 'failed' ? (
                  <button type="button" className="pill text-[var(--ink)]" onClick={() => void loadMore()}>
                    Load older messages
                  </button>
                ) : (
                  'Loading older messages…'
                )}
              </div>
            )}
            {messages.isSuccess && items.length === 0 && (
              <div className="nothing">
                <b>No messages yet</b>
                What you write below goes to {customer}.
              </div>
            )}
            {items.map((item) => {
              switch (item.kind) {
                case 'day':
                  return (
                    <div key={item.key} className="day">
                      {dayTitle(item.at, now)}
                    </div>
                  );
                case 'note':
                  return <TeamNote key={item.key} note={item.note} viewerId={viewer?.id} people={people} />;
                case 'event':
                  return <CallEvent key={item.key} message={item.message} />;
                case 'given':
                  return <Given key={item.key} given={item.given} viewerId={viewer?.id} />;
                case 'gap':
                  return (
                    <div key={item.key} className="event soft" data-long>
                      <WifiOff aria-hidden /> {gapEvent(item.gap, now)}
                    </div>
                  );
                case 'back':
                  return <CameBack key={item.key} kind={item.event.kind} reminder={item.reminder} viewerId={viewer?.id} customer={firstName(customer)} now={now} />;
                case 'happened':
                  return (
                    <div key={item.key} className="event soft" data-long>
                      <UserPen aria-hidden />
                      <span>
                        {item.text}
                        {!item.isState && `${item.text.endsWith('.') ? ' ' : ', '}${clockTime(item.at)}`}
                      </span>
                    </div>
                  );
                case 'message':
                  return (
                    <MessageBubble
                      key={item.key}
                      item={item}
                      viewerId={viewer?.id}
                      blocked={blocked}
                      approved={approved}
                      onPhone={!number || number.provider === 'UNOFFICIAL' || !!number.phoneApp}
                      stillWaits={
                        item.message.automatic && conversation.waitingSince && item.message.createdAt >= conversation.waitingSince
                          ? firstName(customer)
                          : null
                      }
                      getNewMediaUrl={getNewMediaUrl}
                      customer={customer}
                      numberName={ownName}
                      isAlone={isAlone}
                      tools={toolsOf?.(item.message) ?? null}
                      isTabStop={item.message.id === tabStop}
                      isMenuOpen={item.message.id === menu?.messageId}
                      onOpenMenu={(id, from, isReact) => openMenu(shown.find((m) => m.id === id), from, isReact, from.matches(':focus-visible'))}
                      onQuote={quoteMessage}
                      isOpeningQuote={item.message.id === opening?.quotedBy}
                      onJump={jump}
                    />
                  );
              }
            })}
            {ask !== undefined && <AskPreview customer={customer} text={ask} />}
            {isFilling && number && <ApprovedPreview conversation={conversation} number={number} />}
          </div>
        </div>
        {(hasNew || isAway) && (
          <button
            type="button"
            className="pill new-message"
            onClick={() => {
              toEnd();
              focusChat(); // this button is gone
            }}
          >
            {hasNew ? 'New message' : 'Newest messages'} {hasNew ? <ChevronDown /> : <ArrowDown />}
          </button>
        )}
      </div>
      {menu && menuFor && menuTools && viewer && (
        <MessageMenu
          key={`${menu.messageId}-${menu.x}-${menu.y}`}
          message={menuFor}
          at={menu}
          tools={menuTools}
          why={why}
          numberName={ownName}
          color={colorOf(number)}
          viewerId={viewer.id}
          onShowOriginal={(id) => void jump(id, menuFor.id)}
          onClose={() => setMenu(null)}
        />
      )}
      <div role="status" className="sr-only">
        {announced}
      </div>
      <div role="status">
        {typing && (
          <div className="typing">
            <PersonAvatar name={typing.userName} size="xs" />
            {firstName(typing.userName)} is replying…
          </div>
        )}
      </div>
      <Composer
        conversation={conversation}
        number={number}
        onReconnect={onReconnect}
        // After React has shown the new message.
        onSent={() => requestAnimationFrame(toEnd)}
      />
    </>
  );
}

function Given({
  given,
  viewerId,
}: {
  given: ConversationAssignmentInfo;
  viewerId: string | undefined;
}): JSX.Element {
  const by = given.givenById === viewerId ? 'You' : given.givenByName;
  const to = given.userId === viewerId ? 'you' : given.userName;
  return (
    <div className="event soft">
      <UserCheck aria-hidden /> {by} gave {to} this chat, {clockTime(given.assignedAt)}
    </div>
  );
}

function CameBack({ kind, reminder, viewerId, customer, now }: {
  kind: ChatEvent['kind'];
  reminder: NonNullable<ChatEvent['reminder']>;
  viewerId: string | undefined;
  customer: string;
  now: number;
}): JSX.Element {
  const { userId, userName, askedAt, byUserId, byUserName } = reminder;
  const who = userId && (userId === viewerId ? 'you' : firstName(userName ?? ''));
  const removed = (): string => {
    const by = !byUserId ? 'Somebody' : byUserId === viewerId ? 'You' : firstName(byUserName ?? '');
    return `${by} removed ${!who ? 'a' : who === 'you' ? 'your' : `${who}’s`} reminder`;
  };
  return (
    <div className="event soft">
      <AlarmClock aria-hidden />
      {kind === 'REMINDER_REMOVED'
        ? removed()
        : kind === 'REMINDER_EARLY'
          ? `Back early, because ${customer} wrote`
          : `Back as ${who ? `${who} ` : ''}asked${askedAt ? ` ${whenText(askedAt, now)}` : ''}`}
    </div>
  );
}

/** The first message below the toolbar, found by halving because this runs on every scroll. */
function firstOnScreen(
  scroller: HTMLElement,
  content: HTMLElement | null,
): { row: HTMLElement; gap: number } | null {
  const rows = [...(content?.querySelectorAll<HTMLElement>(':scope > :is(.bubble, .event)') ?? [])];
  // On a phone a notice can move the messages down, from below the toolbar.
  const top = scroller.scrollTop + Math.max(0, TOOLBAR - scroller.offsetTop);
  let from = 0;
  let to = rows.length - 1;
  while (from < to) {
    const middle = (from + to) >> 1;
    if (rows[middle]!.offsetTop + rows[middle]!.offsetHeight > top) to = middle;
    else from = middle + 1;
  }
  const row = rows[from];
  return row ? { row, gap: row.offsetTop + scroller.offsetTop - scroller.scrollTop } : null;
}

/** Not under the toolbar, and not cut off at the end. */
function keepInView(scroller: HTMLElement, row: HTMLElement): void {
  const { offsetTop: top, offsetHeight: height } = row;
  if (top < scroller.scrollTop + TOOLBAR + 12) scroller.scrollTop = top - TOOLBAR - 20;
  else if (top + height > scroller.scrollTop + scroller.clientHeight - 12) scroller.scrollTop = top + height - scroller.clientHeight + 24;
}

function LoadingMessages(): JSX.Element {
  return (
    <div className="flex flex-col gap-2" role="status" aria-label="Loading messages">
      <Skeleton className="h-9 w-2/5 rounded-[17px]" />
      <Skeleton className="h-14 w-1/2 rounded-[17px]" />
      <Skeleton className="h-9 w-1/3 self-end rounded-[17px]" />
      <Skeleton className="h-9 w-2/5 rounded-[17px]" />
    </div>
  );
}

function LoadingChat(): JSX.Element {
  return (
    <section className="chat" aria-busy="true">
      <header className="toolbar chat-toolbar">
        <Skeleton className="h-7 w-7 rounded-full" />
        <Skeleton className="h-4 w-36" />
      </header>
      <div className="messages">
        <div className="messages-inner">
          <LoadingMessages />
        </div>
      </div>
      <div className="notice h-[78px]" />
    </section>
  );
}
