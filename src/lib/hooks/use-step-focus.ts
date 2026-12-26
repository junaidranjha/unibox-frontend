import { useEffect, useRef } from 'react';

/** When a step of a dialog replaces another, the keyboard and screen readers go to its title. */
export function useStepFocus(step: unknown): React.RefObject<HTMLHeadingElement | null> {
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current !== step) title.current?.focus();
    shown.current = step;
  }, [step]);
  return title;
}
