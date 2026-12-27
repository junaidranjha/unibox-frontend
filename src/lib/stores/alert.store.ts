'use client';

import { create } from 'zustand';

/** What the browser allows. "none": it has no pop-ups for us, as on phones. */
export type PopupState = 'none' | 'default' | 'granted' | 'denied';

const LATER = 'unibox.popups-later';

function saidLater(): boolean {
  try {
    return localStorage.getItem(LATER) === 'yes';
  } catch {
    return false; // storage can be blocked
  }
}

interface AlertState {
  popups: PopupState;
  /** The browser's own question is open. */
  isAsking: boolean;
  /** It was closed without an answer, so we may ask again. */
  isUnanswered: boolean;
  /** Chats somebody wrote in while nobody looked at the app, as a reason to ask for pop-ups. */
  missed: string[];
  /** A message came, and no tab was allowed to make a sound. */
  isSilent: boolean;
  /** For good in this browser. Settings still offers them. */
  askLater: () => void;
  miss: (chat: string) => void;
}

export const useAlertStore = create<AlertState>((set) => ({
  popups: 'none',
  isAsking: false,
  isUnanswered: false,
  missed: [],
  isSilent: false,
  askLater: () => {
    set({ missed: [] });
    try {
      localStorage.setItem(LATER, 'yes');
    } catch {
      /* asked again after the next reload */
    }
  },
  miss: (chat) => set((s) => (saidLater() || s.missed.includes(chat) ? s : { missed: [...s.missed, chat] })),
}));
