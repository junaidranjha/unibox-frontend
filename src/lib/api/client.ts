'use client';

import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { AuthResponse, AuthTokens, Member } from '@/types/api';
import { isSameSession, tokenExpiresWithin, tokenStore } from './tokens';
import { apiErrorCode, apiErrorStatus } from './errors';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

/** Without a limit, a connection that died silently would keep people waiting for ever. */
export const api: AxiosInstance = axios.create({ baseURL: API_URL, timeout: 30_000 });

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

api.interceptors.request.use((config) => {
  const tokens = tokenStore.get();
  if (tokens?.accessToken) {
    config.headers.Authorization = `Bearer ${tokens.accessToken}`;
  }
  return config;
});

/** Clearing the store also clears cached data (see Providers) and sends the user to /login. */
function endSession(err?: unknown): void {
  useAuthStore.getState().clear(apiErrorCode(err) === 'WORKSPACE_DELETED' ? 'workspace-closed' : 'expired');
}

let checkedAt = 0;

/** Pick up a role or permission that an admin changed while this person was signed in. */
export async function refreshRole(): Promise<void> {
  if (Date.now() - checkedAt < 10_000) return;
  checkedAt = Date.now();
  try {
    const { data: me } = await api.get<Member>('/me');
    const { user, setUser } = useAuthStore.getState();
    const { role, canHandOver } = me;
    if (user?.id !== me.userId) return;
    if (user.role !== role || user.canHandOver !== canHandOver) setUser({ ...user, role, canHandOver });
  } catch {
    /* checked again later */
  }
}

/** The stored access token, unless the tab now belongs to a different login than `stale`. */
function tokenOfSameSession(stored: AuthTokens | null, stale: string): string | null {
  return stored && isSameSession(stored.accessToken, stale) ? stored.accessToken : null;
}

async function refreshAccess(stale: string): Promise<string | null> {
  const tokens = tokenStore.get();
  if (!tokens) {
    endSession();
    return null;
  }
  // Another request or tab already replaced the token we were asked to refresh.
  if (tokens.accessToken !== stale) return tokenOfSameSession(tokens, stale);

  const replaced = (): boolean => tokenStore.get()?.refreshToken !== tokens.refreshToken;
  try {
    const { data } = await axios.post<AuthResponse>(
      `${API_URL}/auth/refresh`,
      { refreshToken: tokens.refreshToken },
      { timeout: 15_000 },
    );
    // Signed out, or signed in again, while we waited: do not bring the old session back.
    if (replaced()) return tokenOfSameSession(tokenStore.get(), stale);
    useAuthStore.getState().setSession(data.user, data.tokens);
    return data.tokens.accessToken;
  } catch (err) {
    if (replaced()) return tokenOfSameSession(tokenStore.get(), stale);
    const status = apiErrorStatus(err);
    if (status === 400 || status === 401 || status === 403) {
      endSession(err);
      return null;
    }
    throw err; // network or server trouble says nothing about the session, so keep it
  }
}

let refreshing: Promise<string | null> | null = null;

/**
 * Refresh tokens rotate, so two refreshes with the same token would end the session. One shared
 * promise covers this tab; the Web Lock covers other tabs, whose sockets expire at the same time.
 */
function refreshOnce(stale: string): Promise<string | null> {
  refreshing ??= refreshLocked(stale).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function refreshLocked(stale: string): Promise<string | null> {
  // Browsers offer navigator.locks only on https and localhost.
  if (!navigator.locks) return refreshAccess(stale);
  return await navigator.locks.request('unibox.refresh', () => refreshAccess(stale));
}

/**
 * An access token fit for opening a socket. Pass the token the server last turned away, if any,
 * so it is not offered again. Resolves to null when the session is over; rejects when a refresh
 * was needed but the server could not be reached.
 */
export async function getFreshAccessToken(rejected: string | null): Promise<string | null> {
  const tokens = tokenStore.get();
  if (!tokens) {
    endSession();
    return null;
  }
  if (tokens.accessToken !== rejected && !tokenExpiresWithin(tokens.accessToken, 30)) {
    return tokens.accessToken;
  }
  return refreshOnce(tokens.accessToken);
}

/**
 * Whether whoever asked has signed out since, here or in another tab, or somebody else has signed in. An expired
 * session is not that: the same person goes on. Nor is a deleted account, where the answer says what was deleted.
 */
function isSomebodyElses(config: InternalAxiosRequestConfig | undefined): boolean {
  const used = String(config?.headers.Authorization ?? '').replace(/^Bearer /, '');
  if (!used) return false;
  const { user, ended } = useAuthStore.getState();
  if (user) return !isSameSession(used, tokenStore.get()?.accessToken ?? '');
  return ended === 'signed-out' || ended === null;
}
/** What follows an answer ("Resolved Mia Novak") is not for the next person. So nothing may wait for it: see Providers. */
const unanswered = (): Promise<never> => new Promise(() => undefined);

api.interceptors.response.use(
  (r) => (isSomebodyElses(r.config) ? unanswered() : r),
  async (error: AxiosError) => {
    if (isSomebodyElses(error.config)) return unanswered();
    const original = error.config as RetriableRequestConfig | undefined;
    const status = error.response?.status;

    // A 401 from /auth/* is about the credentials just submitted (login, accept-invite), not
    // about an expired session.
    if (status === 401 && original && !original._retry && !original.url?.includes('/auth/')) {
      original._retry = true;
      const used = String(original.headers.Authorization ?? '').replace(/^Bearer /, '');
      const token = await refreshOnce(used);
      if (token) {
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      }
    }
    // Perhaps this person was an admin until a moment ago.
    if (status === 403 && !original?.url?.includes('/auth/')) void refreshRole();
    return Promise.reject(error);
  },
);
