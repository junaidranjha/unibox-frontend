'use client';

import { create } from 'zustand';
import type { AuthTokens, SessionUser } from '@/types/api';
import { tokenStore } from '@/lib/api/tokens';

type Ending = 'signed-out' | 'expired' | 'workspace-deleted' | 'workspace-closed' | 'account-deleted';
/** Known for sure, so they replace a reason that was only guessed from a refused request. */
const CERTAIN: Ending[] = ['workspace-deleted', 'workspace-closed', 'account-deleted'];

interface AuthState {
  user: SessionUser | null;
  hydrated: boolean;
  /** Why nobody is signed in. The sign-in page explains all but the first. */
  ended: Ending | null;
  setSession: (user: SessionUser, tokens: AuthTokens) => void;
  setUser: (user: SessionUser) => void;
  clear: (why?: Ending) => void;
  hydrate: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  hydrated: false,
  ended: null,
  setSession: (user, tokens) => {
    tokenStore.set(tokens);
    tokenStore.setUser(user);
    set({ user, hydrated: true, ended: null });
  },
  setUser: (user) => {
    tokenStore.setUser(user);
    set({ user });
  },
  clear: (why = 'signed-out') => {
    tokenStore.clear();
    // The first reason counts, because requests that fail after signing out also end up here. But
    // deleting ends the session on the server, which can reach us before the answer does.
    set((s) => ({ user: null, hydrated: true, ended: s.user || CERTAIN.includes(why) ? why : s.ended }));
  },
  hydrate: () => {
    const user = tokenStore.getUser();
    set((s) => ({ user, hydrated: true, ended: user ? null : s.ended }));
  },
}));
