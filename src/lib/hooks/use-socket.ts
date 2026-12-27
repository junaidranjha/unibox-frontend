'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import { toast } from 'sonner';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { patchLoaded, refetchLatest } from '@/lib/api/cache';
import { approvedForKey, NEW_CHAT_OPTIONS, sayApprovedNews } from '@/lib/approved';
import { getFreshAccessToken, refreshRole } from '@/lib/api/client';
import {
  dropConversation,
  loadedConversations,
  placeConversation,
  refetchLists,
  type ConversationPages,
} from '@/lib/api/conversations';
import { messagesKey } from '@/lib/api/messages';
import { contactName } from '@/lib/format';
import { followJoined, loseJoined, showUnsent } from '@/lib/joined';
import { hearAlert } from '@/lib/live-alerts';
import { numberName } from '@/lib/number-name';
import { putMessage, reportFailure } from '@/lib/outbox';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useConnectionStore } from '@/lib/stores/connection.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { cancelUndo, givenToast } from '@/lib/undo';
import type { ApprovedNews, Conversation, Message, Note, WhatsAppNumber } from '@/types/api';

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4000';

const MAX_RETRY_MS = 30_000;
/** A connection that lasts this long was accepted; the server drops rejected ones at once. */
const SETTLED_MS = 5_000;
/** Short breaks are normal. Longer ones are shown, because new messages do not arrive meanwhile. */
const SAY_LOST_AFTER_MS = 4_000;

/** Tell colleagues at most this often that someone is writing, and forget it a little later. */
const TYPING_EVERY_MS = 3_000;
const TYPING_LASTS_MS = 5_000;

type MessagePayload = {
  conversationId: string;
  message: Message;
  /** WhatsApp refused this person's reaction after it had taken it. */
  refusedReactionOf?: string;
};
type AssignedPayload = { conversation: Conversation; assignedByName: string };
type TypingPayload = { conversationId: string; userId: string; userName: string };

let live: Socket | null = null;
let lastTyping = { conversationId: '', at: 0 };

/** Show colleagues who can see this chat that you are writing a reply. The customer is not told. */
export function signalTyping(conversationId: string): void {
  const now = Date.now();
  if (lastTyping.conversationId === conversationId && now - lastTyping.at < TYPING_EVERY_MS) return;
  if (!live?.connected) return;
  lastTyping = { conversationId, at: now };
  live.emit('conversation.typing', { conversationId });
}

/** Events sent while we were away are never replayed, so ask for the current state instead. */
function refetchInbox(qc: QueryClient): void {
  refetchLists(qc);
  for (const key of ['conversation', 'messages', 'notes', 'gaps', 'events', 'whatsapp-numbers']) {
    refetchLatest(qc, [key]);
  }
  refetchLatest(qc, ['approved-messages']);
  refetchLatest(qc, ['approved-for']);
  refetchLatest(qc, NEW_CHAT_OPTIONS);
}

/** This user can no longer see the conversation, or never could. */
function hideConversation(qc: QueryClient, id: string): void {
  const inbox = useInboxStore.getState();
  const open = inbox.selectedConversationId === id;
  const ownDoing = inbox.leaving === id; // and said there
  const deciding = [inbox.handOver?.conversation, inbox.choosing].find((c) => c?.id === id);
  // A list still on its first load may be about to include it.
  const listed = qc
    .getQueriesData<ConversationPages>({ queryKey: ['conversations'] })
    .some(([, list]) => !list || loadedConversations(list).some((c) => c.id === id));

  cancelUndo(id);
  toast.dismiss(givenToast(id));
  const unsent = showUnsent(id);
  if ((open || deciding || unsent) && !ownDoing) {
    const chat =
      qc.getQueryData<Conversation>(['conversation', id]) ??
      deciding ??
      qc.getQueriesData<ConversationPages>({ queryKey: ['conversations'] }).flatMap(([, list]) => loadedConversations(list)).find((c) => c.id === id);
    toast.message(
      chat
        ? `You can no longer see the chat with ${contactName(chat.contact)}`
        : 'That chat is no longer available to you',
      { id: `hidden-${id}`, ...unsent },
    );
    if (deciding) useInboxStore.setState({ handOver: null, choosing: null });
  }
  if (open) inbox.setSelected(null);
  dropConversation(qc, id);
  if (listed) refetchLists(qc);
}

/** Keeps one live connection open for as long as someone is signed in. */
export function useSocket(): void {
  const userId = useAuthStore((s) => s.user?.id);
  const organizationId = useAuthStore((s) => s.user?.organizationId);
  const qc = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    if (!userId) return;

    let stopped = false;
    let attempts = 0;
    let connecting = false;
    let connectedBefore = false;
    let usedToken: string | null = null;
    let rejectedToken: string | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let settledTimer: ReturnType<typeof setTimeout> | undefined;
    let lostTimer: ReturnType<typeof setTimeout> | undefined;
    const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

    // Reconnecting is done here rather than by socket.io, which gives up after a server-side
    // disconnect and would reuse an expired token after a network drop.
    const socket = io(WS_URL, {
      transports: ['websocket'],
      autoConnect: false,
      reconnection: false,
      forceNew: true,
    });
    live = socket;

    function stopTyping(conversationId: string): void {
      clearTimeout(typingTimers.get(conversationId));
      typingTimers.delete(conversationId);
      useInboxStore.getState().setTyping(conversationId, undefined);
    }

    async function connect(): Promise<void> {
      connecting = true;
      let token: string | null = null;
      try {
        token = await getFreshAccessToken(rejectedToken);
      } catch {
        /* server unreachable: try again later */
      }
      if (stopped) return;
      if (!token) {
        retry();
        return;
      }
      usedToken = token;
      socket.auth = { token };
      socket.connect();
    }

    function retry(): void {
      connecting = false;
      clearTimeout(settledTimer);
      if (stopped) return;
      lostTimer ??= setTimeout(() => useConnectionStore.setState({ lost: true }), SAY_LOST_AFTER_MS);
      const ceiling = Math.min(MAX_RETRY_MS, 1_000 * 2 ** attempts);
      attempts += 1;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => void connect(), ceiling * (0.5 + Math.random() / 2));
    }

    function onDown(): void {
      // Inactive means the server ended it (expired, revoked or refused), not the network.
      if (!socket.active) rejectedToken = usedToken;
      retry();
    }

    function found(): void {
      clearTimeout(lostTimer);
      lostTimer = undefined;
      useConnectionStore.setState({ lost: false });
    }

    /** The computer is back on a network: do not wait for the next planned try. */
    function onOnline(): void {
      if (connecting || socket.connected) return;
      attempts = 0;
      clearTimeout(retryTimer);
      void connect();
    }
    window.addEventListener('online', onOnline);

    socket.on('disconnect', onDown);
    socket.on('connect_error', onDown);

    socket.on('connect', () => {
      connecting = false;
      found();
      if (connectedBefore) {
        refetchInbox(qc);
        void refreshRole();
      }
      connectedBefore = true;
      clearTimeout(settledTimer);
      settledTimer = setTimeout(() => {
        attempts = 0;
        // The server subscribes us shortly after "connect"; cover what arrived in between.
        refetchInbox(qc);
      }, SETTLED_MS);
    });

    socket.on('message.created', ({ conversationId, message }: MessagePayload) => {
      putMessage(qc, message);
      const writer = useInboxStore.getState().typing[conversationId];
      if (writer && writer.userId === message.sentByUserId) stopTyping(conversationId);
      if (message.approved) refetchLatest(qc, approvedForKey(conversationId));
      refetchLists(qc);
    });

    socket.on('message.updated', ({ conversationId, message, refusedReactionOf }: MessagePayload) => {
      if (message.sentByUserId === userId) reportFailure(message);
      if (message.approved) refetchLatest(qc, approvedForKey(conversationId)); // it can have failed
      if (refusedReactionOf === userId) {
        // It can come late, when another chat is open.
        const customer = qc.getQueryData<Conversation>(['conversation', conversationId])?.contact;
        toast.error(
          customer
            ? `WhatsApp did not accept your reaction to ${contactName(customer)}. The chat shows what they see now.`
            : 'WhatsApp did not accept your reaction. The chat shows what the customer sees now.',
        );
      }
      putMessage(qc, message);
    });

    socket.on('note.created', ({ conversationId, note }: { conversationId: string; note: Note }) => {
      patchLoaded<Note[]>(qc, ['notes', conversationId], (prev) => [
        ...prev.filter((n) => n.id !== note.id),
        note,
      ]);
      refetchLatest(qc, ['conversation-counts']);
    });

    socket.on('conversation.typing', ({ conversationId, userId: who, userName }: TypingPayload) => {
      if (who === userId) return; // this person, in another tab
      stopTyping(conversationId);
      useInboxStore.getState().setTyping(conversationId, { userId: who, userName });
      typingTimers.set(conversationId, setTimeout(() => stopTyping(conversationId), TYPING_LASTS_MS));
    });

    socket.on('conversation.created', () => refetchLists(qc));

    socket.on('conversation.updated', (conv: Conversation) => {
      // It may have got the messages of another chat. An open one sees to that itself (see message-thread.tsx).
      const known = qc.getQueryData<Conversation>(['conversation', conv.id]);
      if (known && known.lastEventId !== conv.lastEventId) {
        for (const queryKey of [messagesKey(conv.id), ['notes', conv.id]]) qc.removeQueries({ queryKey, type: 'inactive' });
      }
      placeConversation(qc, conv);
      patchLoaded<Conversation>(qc, ['conversation', conv.id], () => conv);
      refetchLists(qc);
      if (conv.assignment?.userId !== userId) toast.dismiss(givenToast(conv.id));
    });

    socket.on('conversation.assigned', ({ conversation, assignedByName }: AssignedPayload) => {
      refetchLatest(qc, ['whatsapp-numbers']); // it may be on a number that is new to this person
      toast.message(`${assignedByName} gave you the chat with ${contactName(conversation.contact)}`, {
        id: givenToast(conversation.id),
        duration: 15_000,
        action: {
          label: 'Open chat',
          onClick: () => {
            useInboxStore.setState({
              selectedConversationId: conversation.id,
              handOver: null,
              choosing: null,
            });
            router.push('/inbox');
          },
        },
      });
    });

    socket.on('number.updated', () => {
      // It may have been added, removed, or given to or taken from this person, with its chats. Or
      // older messages were copied from its phone, also into the open chat.
      for (const key of ['whatsapp-numbers', 'conversation', 'messages', 'gaps', 'mentionable']) refetchLatest(qc, [key]);
      refetchLists(qc);
    });

    socket.on('number.asked', ({ numberId, askedByName }: { numberId: string; askedByName: string }) => {
      const numbers = qc.getQueryData<WhatsAppNumber[]>(['whatsapp-numbers']);
      const number = numbers?.find((n) => n.id === numberId);
      toast.message(`${askedByName} asks you to look at ${number ? numberName(number, numbers) : 'a number'}`, {
        id: `asked-${numberId}`,
        duration: 15_000,
        action: { label: 'Open Numbers', onClick: () => router.push('/numbers') },
      });
    });

    socket.on('approved.updated', (news: Partial<ApprovedNews>) => {
      refetchLatest(qc, ['approved-messages']);
      refetchLatest(qc, ['approved-for']);
      refetchLatest(qc, NEW_CHAT_OPTIONS);
      if (news.id) sayApprovedNews(news as ApprovedNews);
    });
    socket.on('alert', hearAlert);

    socket.on('conversation.hidden', ({ conversationId }: { conversationId: string }) => {
      hideConversation(qc, conversationId);
    });

    socket.on('conversation.joined', ({ conversationId, into }: { conversationId: string; into: string | null }) => {
      if (into) followJoined(qc, conversationId, into);
      else loseJoined(qc, conversationId, userId);
    });

    // The person who deletes it can be signed in elsewhere too, and is told in other words.
    socket.on('workspace.deleted', () => {
      const { user, clear } = useAuthStore.getState();
      clear(user?.role === 'OWNER' ? 'workspace-deleted' : 'workspace-closed');
    });

    void connect();

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearTimeout(settledTimer);
      found();
      window.removeEventListener('online', onOnline);
      typingTimers.forEach(clearTimeout);
      if (live === socket) live = null;
      socket.off();
      socket.disconnect();
    };
  }, [userId, organizationId, qc, router]);
}
