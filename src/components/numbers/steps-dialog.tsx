import { Info } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  startOnTitle,
} from '@/components/ui/dialog';

export const Steps = ({ steps }: { steps: React.ReactNode[] }): JSX.Element => (
  <ol className="list-decimal space-y-1.5 pl-5 text-sm">
    {steps.map((step, i) => (
      <li key={i} className="text-pretty">
        {step}
      </li>
    ))}
  </ol>
);

export const Note = ({ children }: { children: React.ReactNode }): JSX.Element => (
  <p className="flex gap-2.5 rounded-xl bg-[var(--fill)] p-3.5 text-pretty text-[13px]">
    <Info className="soft mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

/** What to do about a number that connecting it again would not repair. */
export function StepsDialog({
  title,
  description,
  steps,
  note,
  children,
  onClose,
}: {
  title: string;
  description: string;
  steps: React.ReactNode[];
  note?: string;
  /** The buttons. */
  children: React.ReactNode;
  onClose: () => void;
}): JSX.Element {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md" onOpenAutoFocus={startOnTitle}>
        <DialogHeader>
          <DialogTitle tabIndex={-1} className="outline-none">
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Steps steps={steps} />
        {note && <Note>{note}</Note>}
        <DialogFooter>{children}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
