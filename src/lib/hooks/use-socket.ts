'use client';

import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { toast } from 'sonner';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { patchLoaded, refetchLatest } from '@/lib/api/cache';
import { getFreshAccessToken } from '@/lib/api/client';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import type { Conversation, Message, Paginated } from '@/types/api';

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4000';

const MAX_RETRY_MS = 30_000;
/** A connection that lasts this long was accepted; the server drops rejected ones at once. */
const SETTLED_MS = 5_000;

type MessagePayload = { conversationId: string; message: Message };

/** Events sent while we were away are never replayed, so ask for the current state instead. */
function refetchInbox(qc: QueryClient): void {
  refetchLatest(qc, ['conversations']);
  refetchLatest(qc, ['conversation']);
  refetchLatest(qc, ['messages']);
}

/** This user can no longer see the conversation, or never could. */
function hideConversation(qc: QueryClient, id: string): void {
  const inbox = useInboxStore.getState();
  const open = inbox.selectedConversationId === id;
  // A list still on its first load may be about to include it.
  const listed = qc
    .getQueriesData<Paginated<Conversation>>({ queryKey: ['conversations'] })
    .some(([, list]) => !list || list.data.some((c) => c.id === id));

  if (open) {
    inbox.setSelected(null);
    toast.message('That conversation is no longer available to you');
  }
  qc.removeQueries({ queryKey: ['conversation', id] });
  qc.removeQueries({ queryKey: ['messages', id] });
  if (!listed) return;
  qc.setQueriesData<Paginated<Conversation>>(
    { queryKey: ['conversations'] },
    (list) => list && { ...list, data: list.data.filter((c) => c.id !== id) },
  );
  refetchLatest(qc, ['conversations']);
}

/** Keeps one live connection open for as long as someone is signed in. */
export function useSocket(): void {
  const userId = useAuthStore((s) => s.user?.id);
  const organizationId = useAuthStore((s) => s.user?.organizationId);
  const qc = useQueryClient();

  useEffect(() => {
    if (!userId) return;

    let stopped = false;
    let attempts = 0;
    let connectedBefore = false;
    let usedToken: string | null = null;
    let rejectedToken: string | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let settledTimer: ReturnType<typeof setTimeout> | undefined;

    // Reconnecting is done here rather than by socket.io, which gives up after a server-side
    // disconnect and would reuse an expired token after a network drop.
    const socket = io(WS_URL, {
      transports: ['websocket'],
      autoConnect: false,
      reconnection: false,
      forceNew: true,
    });

    async function connect(): Promise<void> {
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
      clearTimeout(settledTimer);
      if (stopped) return;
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

    socket.on('disconnect', onDown);
    socket.on('connect_error', onDown);

    socket.on('connect', () => {
      if (connectedBefore) refetchInbox(qc);
      connectedBefore = true;
      clearTimeout(settledTimer);
      settledTimer = setTimeout(() => {
        attempts = 0;
        // The server subscribes us shortly after "connect"; cover what arrived in between.
        refetchInbox(qc);
      }, SETTLED_MS);
    });

    socket.on('message.created', ({ conversationId, message }: MessagePayload) => {
      patchLoaded<Message[]>(qc, ['messages', conversationId], (prev) => [
        ...prev.filter((m) => m.id !== message.id),
        message,
      ]);
      refetchLatest(qc, ['conversations']);
    });

    socket.on('message.updated', ({ conversationId, message }: MessagePayload) => {
      patchLoaded<Message[]>(qc, ['messages', conversationId], (prev) =>
        prev.map((m) => (m.id === message.id ? message : m)),
      );
    });

    socket.on('conversation.created', () => {
      refetchLatest(qc, ['conversations']);
    });

    socket.on('conversation.updated', (conv: Conversation) => {
      patchLoaded<Conversation>(qc, ['conversation', conv.id], () => conv);
      refetchLatest(qc, ['conversations']);
    });

    socket.on('conversation.hidden', ({ conversationId }: { conversationId: string }) => {
      hideConversation(qc, conversationId);
    });

    void connect();

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearTimeout(settledTimer);
      socket.off();
      socket.disconnect();
    };
  }, [userId, organizationId, qc]);
}
