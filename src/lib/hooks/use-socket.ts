'use client';

import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { tokenStore } from '@/lib/api/tokens';
import { useAuthStore } from '@/lib/stores/auth.store';
import type {
  Conversation,
  HistoryStatus,
  Message,
  WhatsAppHistoryBackfillStatus,
  WhatsAppNumber,
  WhatsAppSessionStatus,
} from '@/types/api';

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4000';

type MessagePayload = { conversationId: string; message: Message };

/**
 * Partial update for a WhatsAppNumber row — callers send only the fields that changed
 * (sessionStatus flip, history status flip, etc.). We merge into the cached list.
 * Chapter 7 / Chapter 9.
 */
type WhatsAppNumberUpdatedPayload = {
  numberId: string;
  sessionStatus?: WhatsAppSessionStatus;
  sessionStatusDetail?: string | null;
  historyBackfillStatus?: WhatsAppHistoryBackfillStatus;
  isActive?: boolean;
};

/** One event per chat completed during Chapter 9 backfill. */
type HistoryProgressPayload = {
  numberId: string;
  chatsDone: number;
  chatsTotal: number | null;
  messagesImported: number;
  status: 'RUNNING' | 'COMPLETE' | 'FAILED' | 'CANCELLED';
  error?: string | null;
};

export function useSocket(): Socket | null {
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();
  const ref = useRef<Socket | null>(null);

  useEffect(() => {
    if (!user) return;
    const token = tokenStore.get()?.accessToken;
    if (!token) return;

    const socket = io(WS_URL, { auth: { token }, transports: ['websocket'] });
    ref.current = socket;

    socket.on('message.created', ({ conversationId, message }: MessagePayload) => {
      qc.setQueryData<Message[]>(['messages', conversationId], (prev) =>
        prev ? [...prev.filter((m) => m.id !== message.id), message] : [message],
      );
      qc.invalidateQueries({ queryKey: ['conversations'] });
    });

    socket.on('message.updated', ({ conversationId, message }: MessagePayload) => {
      qc.setQueryData<Message[]>(['messages', conversationId], (prev) =>
        prev ? prev.map((m) => (m.id === message.id ? message : m)) : [message],
      );
    });

    socket.on('conversation.created', () => {
      qc.invalidateQueries({ queryKey: ['conversations'] });
    });

    socket.on('conversation.updated', (conv: Conversation) => {
      qc.setQueryData(['conversation', conv.id], conv);
      qc.invalidateQueries({ queryKey: ['conversations'] });
    });

    // ---------- Chapter 7 / 9 events ----------

    // Any WhatsAppNumber row-level change (session state flip, history status flip).
    // We merge the partial payload into the cached list and the per-id cache.
    socket.on('whatsappNumber.updated', (payload: WhatsAppNumberUpdatedPayload) => {
      qc.setQueryData<WhatsAppNumber[]>(['whatsapp-numbers'], (prev) =>
        prev
          ? prev.map((n) =>
              n.id === payload.numberId
                ? {
                    ...n,
                    ...(payload.sessionStatus !== undefined && { sessionStatus: payload.sessionStatus }),
                    ...(payload.sessionStatusDetail !== undefined && {
                      sessionStatusDetail: payload.sessionStatusDetail,
                    }),
                    ...(payload.historyBackfillStatus !== undefined && {
                      historyBackfillStatus: payload.historyBackfillStatus,
                    }),
                    ...(payload.isActive !== undefined && { isActive: payload.isActive }),
                  }
                : n,
            )
          : prev,
      );
      // Also nudge any live connection-poll + history-status query so UIs waiting on them refresh.
      qc.invalidateQueries({ queryKey: ['unofficial-connection', payload.numberId] });
      qc.invalidateQueries({ queryKey: ['history-status', payload.numberId] });
    });

    // Fires once per chat drained during the Chapter 9 backfill. Drives a progress bar.
    socket.on('whatsappNumber.historyProgress', (payload: HistoryProgressPayload) => {
      qc.setQueryData<HistoryStatus>(['history-status', payload.numberId], (prev) => ({
        numberId: payload.numberId,
        status: payload.status === 'RUNNING' ? 'RUNNING' : payload.status,
        chatsTotal: payload.chatsTotal,
        chatsDone: payload.chatsDone,
        messagesImported: payload.messagesImported,
        startedAt: prev?.startedAt ?? null,
        completedAt: payload.status === 'RUNNING' ? null : prev?.completedAt ?? new Date().toISOString(),
        error: payload.error ?? null,
        cancelRequested: prev?.cancelRequested ?? false,
      }));
      // New conversations get inserted as the backfill progresses — nudge the list.
      qc.invalidateQueries({ queryKey: ['conversations'] });
    });

    return () => {
      socket.disconnect();
      ref.current = null;
    };
  }, [user, qc]);

  return ref.current;
}
