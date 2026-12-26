'use client';

import { create } from 'zustand';

/** Keep in step with the breakpoints in styles/app.css. */
export const SIDEBAR_OVERLAY = '(max-width: 1000px)';
export const DETAILS_OVERLAY = '(max-width: 1240px)';
/** The list and the chat take turns. */
export const ONE_COLUMN = '(max-width: 760px)';
/** With the keyboard open there is room for one line above the reply box. */
export const LITTLE_ROOM = `${ONE_COLUMN}, (max-height: 499px)`;

type Panel = 'sidebar' | 'details';
const OVERLAY: Record<Panel, string> = { sidebar: SIDEBAR_OVERLAY, details: DETAILS_OVERLAY };
const key = (panel: Panel): string => `unibox.${panel}`;

function remembered(panel: Panel): boolean {
  try {
    return localStorage.getItem(key(panel)) !== 'closed';
  } catch {
    return true; // storage can be blocked
  }
}

interface UiState {
  sidebar: boolean;
  details: boolean;
  /** The number whose test is open, on every page the same window. */
  testing: string | null;
  setTesting: (numberId: string | null) => void;
  toggle: (panel: Panel) => void;
  /** Close a panel that covers other content, for example after choosing something in it. */
  closeOverlay: (panel: Panel) => void;
  /** Follow the window: a panel that would cover content starts closed. */
  fitWindow: (panel: Panel) => void;
}

export const useUiStore = create<UiState>((set, get) => ({
  sidebar: false,
  details: false,
  testing: null,
  setTesting: (testing) => set({ testing }),
  toggle: (panel) => {
    const open = !get()[panel];
    set({ [panel]: open });
    if (matchMedia(OVERLAY[panel]).matches) return; // only a choice about the docked panel is kept
    try {
      localStorage.setItem(key(panel), open ? 'open' : 'closed');
    } catch {
      /* not remembered */
    }
  },
  closeOverlay: (panel) => {
    if (matchMedia(OVERLAY[panel]).matches) set({ [panel]: false });
  },
  fitWindow: (panel) =>
    set({ [panel]: !matchMedia(OVERLAY[panel]).matches && remembered(panel) }),
}));
