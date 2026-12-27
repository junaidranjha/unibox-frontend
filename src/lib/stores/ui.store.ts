'use client';

import { create } from 'zustand';

/** Keep in step with the breakpoints in styles/app.css. */
export const SIDEBAR_OVERLAY = '(max-width: 1000px)';
export const DETAILS_OVERLAY = '(max-width: 1240px)';
/** The list and the chat take turns. */
export const ONE_COLUMN = '(max-width: 760px)';
/** So low that a notice above the reply box would leave no room for the messages. */
export const LOW_WINDOW = '(max-height: 499px)';
/** With the keyboard open there is room for one line above the reply box. */
export const LITTLE_ROOM = `${ONE_COLUMN}, ${LOW_WINDOW}`;

/** Phones and tablets. Their browsers have no pop-ups for a page, and stop its sound when it is not on the screen. */
export const TOUCH = '(hover: none) and (pointer: coarse)';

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
  /** The number whose free replies are explained in a window, on every page the same. */
  freeOf: string | null;
  setFreeOf: (numberId: string | null) => void;
  /** On a phone the first steps take turns with the list. */
  stepsOpen: boolean;
  setStepsOpen: (isOpen: boolean) => void;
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
  freeOf: null,
  setFreeOf: (freeOf) => set({ freeOf }),
  stepsOpen: false,
  setStepsOpen: (stepsOpen) => set({ stepsOpen }),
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
