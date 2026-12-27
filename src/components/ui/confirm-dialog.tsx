'use client';

import { TriangleAlert } from 'lucide-react';
import { Button } from './button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog';

/** Ask before something that cannot be undone. The button says what will happen. */
export function ConfirmDialog({
  title,
  description,
  warning,
  action,
  cancel = 'Cancel',
  harmless,
  pending,
  returnFocus,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  /** Something that will be lost. */
  warning?: string | false;
  action: string;
  cancel?: string;
  /** The point is not to delete or switch off something, so the button need not be red. */
  harmless?: boolean;
  pending: boolean;
  returnFocus?: React.ComponentProps<typeof DialogContent>['returnFocus'];
  onConfirm: () => void;
  onClose: () => void;
}): JSX.Element {
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-w-md" returnFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-2.5">
              <p>{description}</p>
              {warning && (
                <p className="flex gap-2 font-medium text-foreground">
                  <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 flex-none text-destructive" /> {warning}
                </p>
              )}
            </div>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            {cancel}
          </Button>
          <Button
            variant={harmless ? 'default' : 'destructive'}
            className="min-w-0 flex-initial"
            busy={pending}
            onClick={onConfirm}
          >
            <span className="cut">{action}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
