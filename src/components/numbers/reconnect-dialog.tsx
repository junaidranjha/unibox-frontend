import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { isBlocked, isTypedIn, needsSteps } from '@/lib/number-problems';
import type { WhatsAppNumber } from '@/types/api';
import { BlockedNumberDialog } from './blocked-number-dialog';
import { ConnectMetaDialog } from './connect-meta-dialog';
import { ConnectPhoneAppDialog } from './connect-phone-app-dialog';
import { ConnectUnofficialDialog } from './connect-unofficial-dialog';
import { MovedNumberDialog } from './moved-number-dialog';

/** "… is marked red", with "Undo". Pointless once people reconnect, and on a phone it would cover the window. */
export const RED_NOTICE = 'test-undo';

/** The way to connect a number again depends on how it was added, and on what happened. It keeps its chats. */
export function ReconnectDialog({ number, onClose }: { number: WhatsAppNumber; onClose: () => void }): JSX.Element {
  const [step, setStep] = useState<'blocked' | 'steps' | 'again' | 'new'>(
    isBlocked(number) ? 'blocked' : needsSteps(number) ? 'steps' : 'again',
  );
  useEffect(() => void toast.dismiss(RED_NOTICE), []);
  if (step === 'blocked') return <BlockedNumberDialog number={number} onClose={onClose} />;
  if (step === 'steps') {
    const isNew = number.outage?.cause === 'NUMBER_CHANGED';
    return <MovedNumberDialog number={number} onGoOn={() => setStep(isNew ? 'new' : 'again')} onClose={onClose} />;
  }
  if (step === 'new') return <ConnectPhoneAppDialog onClose={onClose} />;
  if (number.phoneApp) return <ConnectPhoneAppDialog number={number} onClose={onClose} />;
  if (isTypedIn(number)) return <ConnectMetaDialog number={number} onClose={onClose} />;
  return <ConnectUnofficialDialog open number={number} onOpenChange={(open) => !open && onClose()} />;
}
