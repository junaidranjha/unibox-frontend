import type { UseMutationResult } from '@tanstack/react-query';
import { useRef } from 'react';

/**
 * Starts a form's mutation, but not while it is still running. Disabling the button comes a moment too
 * late for a double click, and the second answer ("already used") would hide the first ("done").
 */
export function useSubmitOnce<Data, Values>(
  { mutateAsync }: Pick<UseMutationResult<Data, Error, Values>, 'mutateAsync'>,
): (values: Values) => void {
  const busy = useRef(false);
  return (values) => {
    if (busy.current) return;
    busy.current = true;
    // Not mutate's own onSettled: that is never called after a reset(). Errors are in the mutation.
    mutateAsync(values)
      .catch(() => undefined)
      .finally(() => {
        busy.current = false;
      });
  };
}
