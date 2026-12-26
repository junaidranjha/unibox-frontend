'use client';

import { create } from 'zustand';
import type { Conversation, ConversationScope } from '@/types/api';

/** A message on its way to the server, or one that did not get there. */
export interface OutgoingMessage {
  clientId: string;
  conversationId: string;
  text: string;
  file?: File;
  createdAt: string;
  /** Set when the request failed. Trying again with the same clientId is safe. */
  error?: string;
  /** The server will not accept it, so trying again is pointless. */
  refused?: boolean;
}

/** Something this person sent did not arrive. */
export interface SendFailure {
  key: string;
  conversationId: string;
  unconfirmed: boolean;
  reason?: string | null;
}

/** An agent is about to lose a chat for good, and confirms it first. */
export interface HandOver {
  conversation: Conversation;
  /** Null to release it, for someone who does not have its number. */
  to: { userId: string; name: string; /** Tells two people with one name apart. */ hint?: string } | null;
}

interface InboxState {
  selectedConversationId: string | null;
  numberFilter: string | null;
  scope: ConversationScope;
  search: string;
  /** Unsent text by conversation id, so a draft can only be sent to the chat it was typed in. */
  drafts: Record<string, string>;
  noteDrafts: Record<string, string>;
  /** A chosen file that is not sent yet, by conversation id. */
  files: Record<string, File | undefined>;
  outbox: OutgoingMessage[];
  /** The latest one, for a warning when its chat is not on screen. */
  failure: SendFailure | null;
  handOver: HandOver | null;
  /** The chat this person is giving up right now, so losing it is no surprise. */
  leaving: string | null;
  /** Choosing who gets this chat, in a team too large for a menu. */
  choosing: Conversation | null;
  /** Who is writing a reply, by conversation id. */
  typing: Record<string, { userId: string; userName: string } | undefined>;
  /** The cursor is in the reply box, so on a phone the keyboard takes half of the screen. */
  isWriting: boolean;
  setSelected: (id: string | null) => void;
  setNumberFilter: (id: string | null) => void;
  setScope: (scope: ConversationScope) => void;
  setSearch: (search: string) => void;
  setDraft: (conversationId: string, text: string) => void;
  setNoteDraft: (conversationId: string, text: string) => void;
  setFile: (conversationId: string, file: File | undefined) => void;
  putOutgoing: (message: OutgoingMessage) => void;
  dropOutgoing: (clientId: string) => void;
  setTyping: (conversationId: string, who: { userId: string; userName: string } | undefined) => void;
  reset: () => void;
}

const initialState = {
  selectedConversationId: null,
  numberFilter: null,
  scope: 'all',
  search: '',
  drafts: {},
  noteDrafts: {},
  files: {},
  outbox: [],
  failure: null,
  handOver: null,
  leaving: null,
  choosing: null,
  typing: {},
  isWriting: false,
} satisfies Partial<InboxState>;

export const useInboxStore = create<InboxState>((set) => ({
  ...initialState,
  setSelected: (id) => set({ selectedConversationId: id }),
  setNumberFilter: (id) => set({ numberFilter: id }),
  setScope: (scope) => set({ scope }),
  setSearch: (search) => set({ search }),
  setDraft: (id, text) => set((s) => ({ drafts: { ...s.drafts, [id]: text } })),
  setNoteDraft: (id, text) => set((s) => ({ noteDrafts: { ...s.noteDrafts, [id]: text } })),
  setFile: (id, file) => set((s) => ({ files: { ...s.files, [id]: file } })),
  putOutgoing: (message) =>
    set((s) => ({
      outbox: s.outbox.some((m) => m.clientId === message.clientId)
        ? s.outbox.map((m) => (m.clientId === message.clientId ? message : m))
        : [...s.outbox, message],
    })),
  dropOutgoing: (clientId) =>
    set((s) =>
      s.outbox.some((m) => m.clientId === clientId)
        ? { outbox: s.outbox.filter((m) => m.clientId !== clientId) }
        : s,
    ),
  setTyping: (id, who) => set((s) => ({ typing: { ...s.typing, [id]: who } })),
  reset: () => set(initialState),
}));
