'use client';

import { create } from 'zustand';
import type { AuthTokens, SessionUser } from '@/types/api';
import { tokenStore } from '@/lib/api/tokens';

interface AuthState {
  user: SessionUser | null;
  hydrated: boolean;
  /** Why nobody is signed in. Only an ended session needs explaining. */
  ended: 'signed-out' | 'expired' | null;
  setSession: (user: SessionUser, tokens: AuthTokens) => void;
  setUser: (user: SessionUser) => void;
  clear: (why?: 'signed-out' | 'expired') => void;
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
    // The first reason counts: requests that fail after signing out also end up here.
    set((s) => ({ user: null, hydrated: true, ended: s.user ? why : s.ended }));
  },
  hydrate: () => {
    const user = tokenStore.getUser();
    set((s) => ({ user, hydrated: true, ended: user ? null : s.ended }));
  },
}));
