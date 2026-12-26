import type { WhatsAppNumber } from '@/types/api';
import { ConnectMetaDialog } from './connect-meta-dialog';
import { ConnectPhoneAppDialog } from './connect-phone-app-dialog';
import { ConnectUnofficialDialog } from './connect-unofficial-dialog';

/** Added with typed-in Meta details, rather than through Meta's own window. */
const isTypedIn = (n: WhatsAppNumber): boolean => n.provider === 'META' && !n.phoneApp;

/** Whether an owner or admin can do something here to get it connected again. */
export const canReconnect = (n: WhatsAppNumber): boolean =>
  n.isActive && !n.isConnected && (n.provider === 'UNOFFICIAL' || !!n.phoneApp || isTypedIn(n));

/** The way to connect a number again depends on how it was added. It keeps its chats. */
export function ReconnectDialog({ number, onClose }: { number: WhatsAppNumber; onClose: () => void }): JSX.Element {
  if (number.phoneApp) return <ConnectPhoneAppDialog number={number} onClose={onClose} />;
  if (isTypedIn(number)) return <ConnectMetaDialog number={number} onClose={onClose} />;
  return <ConnectUnofficialDialog open number={number} onOpenChange={(open) => !open && onClose()} />;
}
