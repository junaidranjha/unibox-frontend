import { ChevronDown } from 'lucide-react';
import { forwardRef } from 'react';
import { cn } from '@/lib/utils';

/** The browser's own list of choices, in a field that looks like our others. */
export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <span className="relative block flex-none">
      <select
        ref={ref}
        className={cn(
          'h-9 w-full cursor-default appearance-none text-ellipsis rounded-md border border-input bg-[var(--field)] pl-3 pr-8 text-base max-[760px]:h-10 sm:text-sm',
          className,
        )}
        {...props}
      />
      <ChevronDown
        aria-hidden
        className="soft pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
      />
    </span>
  ),
);
Select.displayName = 'Select';
