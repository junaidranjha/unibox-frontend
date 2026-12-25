import type { NumberColor, WhatsAppNumber } from '@/types/api';
import { cn } from '@/lib/utils';

/** The SIM card shape marks one of your numbers, everywhere and nowhere else. */
export function SimMark({ detailed, className }: { detailed?: boolean; className?: string }): JSX.Element {
  return (
    <svg viewBox="0 0 20 24" className={cn('sim', className)} aria-hidden="true">
      <path
        fill="currentColor"
        d="M3 0h9.2a3 3 0 0 1 2.1.9l4.8 4.8a3 3 0 0 1 .9 2.1V21a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V3a3 3 0 0 1 3-3Z"
      />
      <rect x="4.6" y="10" width="10.8" height="9" rx="2.6" fill="var(--n-hole)" />
      {detailed && <path stroke="currentColor" strokeWidth="1.3" d="M4.6 14.5h3.4M12 14.5h3.4" />}
    </svg>
  );
}

/** Until the numbers have loaded, chats use a neutral colour. */
export const colorOf = (number: WhatsAppNumber | undefined): NumberColor => number?.color ?? 'SLATE';

/** A number's mark and name, always together: colour alone never says which number it is. */
export function NumberTag({ number }: { number: WhatsAppNumber | undefined }): JSX.Element {
  return (
    <span className="number-tag" data-color={colorOf(number)}>
      <SimMark />
      <span className="cut">{number?.displayName ?? 'Your number'}</span>
    </span>
  );
}

export function LogoMark({ className }: { className?: string }): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className={cn('h-[19px] w-[19px] text-primary', className)} aria-hidden="true">
      <path
        fill="currentColor"
        d="M6 2.5h9a3 3 0 0 1 2.1.9l3.5 3.5a3 3 0 0 1 .9 2.1v6a3.5 3.5 0 0 1-3.5 3.5h-6.4l-4.2 3.6a.8.8 0 0 1-1.3-.6v-3H6A3.5 3.5 0 0 1 2.5 15V6A3.5 3.5 0 0 1 6 2.5Z"
      />
    </svg>
  );
}
