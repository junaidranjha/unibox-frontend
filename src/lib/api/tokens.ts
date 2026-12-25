import type { AuthTokens, SessionUser } from '@/types/api';

const ACCESS = 'unibox.access';
const REFRESH = 'unibox.refresh';
export const USER_STORAGE_KEY = 'unibox.user';

function claims(token: string): { sub?: string; org?: string; exp?: number } {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)) as { sub?: string; org?: string; exp?: number };
  } catch {
    return {};
  }
}

export function tokenExpiresWithin(token: string, seconds: number): boolean {
  const { exp } = claims(token);
  return exp !== undefined && exp * 1000 <= Date.now() + seconds * 1000;
}

/** Whether two access tokens belong to the same person in the same workspace. */
export function isSameSession(a: string, b: string): boolean {
  const [x, y] = [claims(a), claims(b)];
  return x.sub !== undefined && x.sub === y.sub && x.org === y.org;
}

export const tokenStore = {
  get(): AuthTokens | null {
    if (typeof window === 'undefined') return null;
    const accessToken = localStorage.getItem(ACCESS);
    const refreshToken = localStorage.getItem(REFRESH);
    if (!accessToken || !refreshToken) return null;
    return { accessToken, refreshToken };
  },
  set(tokens: AuthTokens): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(ACCESS, tokens.accessToken);
    localStorage.setItem(REFRESH, tokens.refreshToken);
  },
  clear(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(ACCESS);
    localStorage.removeItem(REFRESH);
    localStorage.removeItem(USER_STORAGE_KEY);
  },
  getUser(): SessionUser | null {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  },
  setUser(user: SessionUser): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  },
};
