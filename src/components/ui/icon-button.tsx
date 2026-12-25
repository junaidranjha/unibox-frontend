import { forwardRef } from 'react';
import { cn } from '@/lib/utils';

interface Props extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Read by screen readers and shown as the tooltip. */
  label: string;
}

/** A button with only an icon. */
export const IconButton = forwardRef<HTMLButtonElement, Props>(
  ({ label, className, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn('icon-button', className)}
      {...props}
    />
  ),
);
IconButton.displayName = 'IconButton';
