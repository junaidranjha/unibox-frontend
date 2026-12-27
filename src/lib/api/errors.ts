import axios from 'axios';
import { APP_NAME } from '@/lib/brand';

export const SERVER_PROBLEM = `${APP_NAME} had a problem. Try again in a moment.`;

export function apiErrorStatus(err: unknown): number | undefined {
  return axios.isAxiosError(err) ? err.response?.status : undefined;
}

/** Only a few answers have one: those the app itself acts on. */
export function apiErrorCode(err: unknown): string | undefined {
  return axios.isAxiosError<{ code?: string }>(err) ? err.response?.data?.code : undefined;
}

/** The approved message that the customer has just got, when the server sent no other one because of it. */
export function otherSentId(err: unknown): string | undefined {
  return axios.isAxiosError<{ sentId?: string }>(err) ? err.response?.data?.sentId : undefined;
}

/**
 * The backend's own message for a failed request, or `fallback` if it did not send one. A fallback
 * that says what went wrong ("The role was not changed") also serves for a crash of the server; one
 * that blames the connection does not, so then pass SERVER_PROBLEM as `crashed`.
 */
export function apiErrorMessage(err: unknown, fallback: string, crashed = fallback): string {
  if (!axios.isAxiosError<{ message?: string | string[] }>(err)) return fallback;
  const status = err.response?.status;
  if (status === 500) return crashed; // it only says "Internal server error"
  const message = err.response?.data?.message;
  if (status === 429 && !message) return 'Too many tries. Wait a few minutes, then try again.';
  if (Array.isArray(message)) return message.join('\n') || fallback;
  return message || fallback;
}

/** Why something did not load: our server's fault, or no answer at all. */
export const loadProblem = (err: unknown): string =>
  apiErrorStatus(err) ? SERVER_PROBLEM : 'Check your internet connection.';
