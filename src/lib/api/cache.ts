import type { QueryClient, QueryKey } from '@tanstack/react-query';

const waiting = new WeakMap<QueryClient, Set<string>>();

/**
 * Refetch matching queries so they include everything the server knows right now.
 *
 * A request already in flight may have been answered before the change we are reacting to, and
 * `invalidateQueries` alone joins a first load instead of restarting it. So queries that are
 * fetching are refetched once more after they settle, at most once however many events arrive.
 */
export function refetchLatest(qc: QueryClient, queryKey: QueryKey): void {
  const queued = waiting.get(qc) ?? new Set<string>();
  waiting.set(qc, queued);

  for (const query of qc.getQueryCache().findAll({ queryKey })) {
    const invalidate = (): Promise<void> =>
      qc.invalidateQueries({ queryKey: query.queryKey, exact: true });

    if (query.state.fetchStatus === 'idle') {
      void invalidate();
      continue;
    }
    if (queued.has(query.queryHash)) continue;
    queued.add(query.queryHash);
    void Promise.resolve(query.promise)
      .catch(() => undefined)
      .then(() => {
        queued.delete(query.queryHash);
        return invalidate();
      });
  }
}

/**
 * Apply a live event to a query that is already loaded. Never creates an entry: a partial value
 * would look like the complete one.
 */
export function patchLoaded<T>(qc: QueryClient, queryKey: QueryKey, update: (prev: T) => T): void {
  const query = qc.getQueryCache().find({ queryKey, exact: true });
  if (!query) return;
  const { data, dataUpdatedAt, fetchStatus, isInvalidated } = query.state;

  if (data !== undefined) {
    // Keep the original timestamp: one event does not make the rest of the data fresh.
    qc.setQueryData<T>(queryKey, (prev) => (prev === undefined ? prev : update(prev)), {
      updatedAt: dataUpdatedAt,
    });
  }
  // setQueryData clears the invalidated flag, and an in-flight response may lack this change.
  if (data === undefined || isInvalidated || fetchStatus !== 'idle') refetchLatest(qc, queryKey);
}
