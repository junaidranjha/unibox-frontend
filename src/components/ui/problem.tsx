'use client';

import { TriangleAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';

/** What went wrong, inside a dialog and read out at once. In a long form it comes into view by itself. */
export function Problem({ children }: { children: React.ReactNode }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In newer browsers this returns something, which an effect must not.
    void box.current?.scrollIntoView({ block: 'nearest' });
  }, [children]);
  return (
    <div
      ref={box}
      className="scroll-my-5 flex items-start gap-2.5 rounded-xl bg-[var(--bad-fill)] p-3.5 text-[13px]"
      role="alert"
    >
      <TriangleAlert className="mt-0.5 h-4 w-4 flex-none text-[var(--bad)]" aria-hidden="true" />
      <p className="min-w-0 whitespace-pre-line text-pretty">{children}</p>
    </div>
  );
}
