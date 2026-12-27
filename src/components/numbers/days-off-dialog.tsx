'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { wrongDaysOff } from '@/lib/working-hours';
import type { DaysOff } from '@/types/api';

interface Props {
  today: string;
  /** Those that are there already. */
  list: DaysOff[];
  onAdd: (days: DaysOff) => void;
  onClose: () => void;
}

export function DaysOffDialog({ today, list, onAdd, onClose }: Props): JSX.Element {
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [tried, setTried] = useState(false);
  const problem = wrongDaysOff({ from, to: to || from }, list, today);
  const shown = tried ? problem : null;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add days off</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (problem) document.getElementById('off-from')?.focus();
            else onAdd({ name: name.trim() || 'Closed', from, to: to || from });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="off-name">Name, for your team</Label>
            <Input id="off-name" maxLength={40} autoComplete="off" placeholder="For example, Summer break" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <div className="grid gap-3 min-[420px]:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="off-from">First day</Label>
                <Input id="off-from" type="date" min={today} max="2100-12-31" value={from} aria-invalid={!!shown} aria-describedby="off-help" onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="off-to">Last day</Label>
                <Input id="off-to" type="date" min={from || today} max="2100-12-31" value={to} aria-describedby="off-help" onChange={(e) => setTo(e.target.value)} />
              </div>
            </div>
            <p id="off-help" aria-live="polite" className={shown ? 'mt-1.5 text-xs text-destructive' : 'soft mt-1.5 text-xs'}>
              {shown ?? 'Leave the last day empty for one day.'}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Add</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
