import { forwardRef } from 'react';
import { Input } from './input';
import { Label } from './label';

interface Props extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

/** A labelled text field that says what is wrong with it. */
export const Field = forwardRef<HTMLInputElement, Props>(({ id, label, error, hint, ...props }, ref) => (
  <div className="space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    <Input id={id} ref={ref} aria-invalid={!!error} aria-describedby={`${id}-help`} {...props} />
    <p id={`${id}-help`} aria-live="polite" className={error ? 'text-xs text-destructive' : 'soft text-xs'}>
      {error ?? hint}
    </p>
  </div>
));
Field.displayName = 'Field';
