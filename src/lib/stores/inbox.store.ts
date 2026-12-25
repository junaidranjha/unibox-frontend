'use client';

import { create } from 'zustand';

interface InboxState {
  selectedConversationId: string | null;
  numberFilter: string | null;
  scope: 'all' | 'mine' | 'unassigned';
  /** Unsent text by conversation id, so a draft can only be sent to the chat it was typed in. */
  drafts: Record<string, string>;
  setSelected: (id: string | null) => void;
  setNumberFilter: (id: string | null) => void;
  setScope: (scope: 'all' | 'mine' | 'unassigned') => void;
  setDraft: (conversationId: string, text: string) => void;
  reset: () => void;
}

const initialState = {
  selectedConversationId: null,
  numberFilter: null,
  scope: 'all',
  drafts: {},
} satisfies Partial<InboxState>;

export const useInboxStore = create<InboxState>((set) => ({
  ...initialState,
  setSelected: (id) => set({ selectedConversationId: id }),
  setNumberFilter: (id) => set({ numberFilter: id }),
  setScope: (scope) => set({ scope }),
  setDraft: (conversationId, text) =>
    set((s) => ({ drafts: { ...s.drafts, [conversationId]: text } })),
  reset: () => set(initialState),
}));
