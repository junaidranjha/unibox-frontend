'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Note, Steps } from '@/components/numbers/steps-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, startOnTitle } from '@/components/ui/dialog';
import { useAlertStore } from '@/lib/stores/alert.store';

const STEPS = {
  Chrome: ['Click the small icon at the left of the address bar.', 'Next to “Notifications”, choose “Allow”.', 'Come back here. We notice it by ourselves.'],
  Safari: ['Open the Safari menu, then Settings, then Websites.', 'Choose “Notifications” on the left and find this page.', 'Choose “Allow” and come back here.'],
  Firefox: ['Click the lock at the left of the address bar.', 'Remove the block next to “Send notifications”.', 'Reload this page and turn on pop-ups in Settings.'],
  Edge: ['Click the lock at the left of the address bar.', 'Next to “Notifications”, choose “Allow”.', 'Come back here. We notice it by ourselves.'],
};
type Browser = keyof typeof STEPS;

function thisBrowser(): Browser {
  const { userAgent } = navigator;
  if (userAgent.includes('Edg/')) return 'Edge';
  if (userAgent.includes('Firefox/')) return 'Firefox';
  return userAgent.includes('Chrome/') ? 'Chrome' : 'Safari';
}

/** A page cannot ask twice, so this says how to allow pop-ups by hand. */
export function AllowPopupsDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const [browser, setBrowser] = useState(thisBrowser);
  const [isStillBlocked, setStillBlocked] = useState(false);
  const popups = useAlertStore((s) => s.popups);
  useEffect(() => {
    if (popups === 'denied') return;
    if (popups === 'granted') toast.success('Pop-ups are allowed again');
    onClose();
  }, [popups, onClose]);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md" onOpenAutoFocus={startOnTitle}>
        <DialogHeader>
          <DialogTitle tabIndex={-1} className="outline-none">
            Allow pop-ups again
          </DialogTitle>
          <DialogDescription>
            Your browser remembers that they were blocked, and only you can change that. Until then, your
            other alerts still work.
          </DialogDescription>
        </DialogHeader>
        <div className="segments !flex w-full" role="group" aria-label="Your browser">
          {(Object.keys(STEPS) as Browser[]).map((b) => (
            <button key={b} type="button" aria-pressed={b === browser} onClick={() => setBrowser(b)}>
              {b}
            </button>
          ))}
        </div>
        <Steps steps={STEPS[browser]} />
        <Note>
          Allowed, but still nothing? Your computer can hold them back too. Look under Notifications in its own settings,
          and check that “Do not disturb” is off.
        </Note>
        <p className="text-[13px] text-[var(--bad)] empty:hidden" role="alert">
          {isStillBlocked && 'This browser still blocks them. Go through the steps once more, or reload the page.'}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={() => setStillBlocked(Notification.permission === 'denied')}>I have allowed them</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
