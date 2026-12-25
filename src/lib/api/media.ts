import { API_URL } from './client';

/** Media paths are signed and relative to the backend origin. Absolute URLs are left alone. */
export function resolveMediaUrl(url: string): string {
  if (/^([a-z][a-z\d+.-]*:|\/\/)/i.test(url)) return url;
  try {
    return new URL(url, new URL(API_URL).origin).href;
  } catch {
    return url; // NEXT_PUBLIC_API_URL is itself relative, so the backend shares our origin
  }
}

/** True when a signed media link carries an `exp` that has passed. */
export function isExpiredMediaUrl(url: string): boolean {
  const exp = Number(/[?&]exp=(\d+)/.exec(url)?.[1]);
  if (!exp) return false;
  return (exp > 1e12 ? exp : exp * 1000) <= Date.now(); // milliseconds or seconds
}
