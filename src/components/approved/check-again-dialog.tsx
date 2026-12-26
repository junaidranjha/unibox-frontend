'use client';

import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { dateWords, WHATSAPP_MANAGER } from '@/lib/approved';
import type { ApprovedMessage } from '@/types/api';

/** Meta takes this request only on its own page, and tells nobody else that it was made. */
export function CheckAgainDialog({
  message,
  now,
  onOpened,
  onClose,
  returnFocus,
}: {
  message: ApprovedMessage;
  now: number;
  onOpened: () => void;
  onClose: () => void;
  returnFocus: React.ComponentProps<typeof DialogContent>['returnFocus'];
}): JSX.Element {
  const until = message.newCheck?.until;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md" returnFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>Ask WhatsApp to check again</DialogTitle>
          <DialogDescription>
            You do this in Meta’s WhatsApp Manager, {until ? `until ${dateWords(until, now)}` : 'within 60 days after the change'}.
            If WhatsApp agrees that “{message.name}” is no advertising, it costs less, and this changes here. A no is only
            shown in Meta’s Business Support.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button asChild>
            <a href={WHATSAPP_MANAGER} target="_blank" rel="noopener noreferrer" onClick={onOpened}>
              Open WhatsApp Manager
              <ExternalLink aria-hidden="true" />
              <span className="sr-only">, opens a new tab</span>
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
