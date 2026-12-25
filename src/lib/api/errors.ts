import axios from 'axios';

/** The backend's own message for a failed request, or `fallback` if it did not send one. */
export function apiErrorMessage(err: unknown, fallback: string): string {
  if (!axios.isAxiosError<{ message?: string | string[] }>(err)) return fallback;
  const message = err.response?.data?.message;
  if (Array.isArray(message)) return message.join('\n') || fallback;
  return message || fallback;
}

export function apiErrorStatus(err: unknown): number | undefined {
  return axios.isAxiosError(err) ? err.response?.status : undefined;
}
