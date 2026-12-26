'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { useNumberName } from '@/lib/hooks/use-inbox-data';
import type { WhatsAppNumber } from '@/types/api';

export function RenameNumberDialog({ number, onClose }: { number: WhatsAppNumber; onClose: () => void }): JSX.Element {
  const qc = useQueryClient();
  const title = useNumberName(number);
  const [name, setName] = useState(number.displayName);
  const save = useMutation({
    mutationFn: () => numbersApi.update(number.id, { displayName: name.trim() }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'The name was not saved. Try again.')),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Rename {title}</DialogTitle>
          <DialogDescription>Only your team sees this name. Customers do not.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() && !save.isPending) save.mutate();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="number-name">Name</Label>
            <Input id="number-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim()} busy={save.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
