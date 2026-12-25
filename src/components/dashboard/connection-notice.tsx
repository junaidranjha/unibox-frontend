'use client';

import { WifiOff } from 'lucide-react';
import { useConnectionStore } from '@/lib/stores/connection.store';

/** Without a live connection the inbox looks normal but nothing new arrives, so say it. */
export function ConnectionNotice(): JSX.Element {
  const lost = useConnectionStore((s) => s.lost);
  return (
    <div role="status">
      {lost && (
        <div className="connection-lost">
          <WifiOff aria-hidden="true" />
          No connection. New messages will appear when it is back.
        </div>
      )}
    </div>
  );
}
