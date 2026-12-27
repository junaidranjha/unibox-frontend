'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { configApi } from '@/lib/api/endpoints';
import { AddNumberDialog } from './add-number-dialog';
import { Connect360DialogButton } from './connect-360dialog-button';
import { ConnectNumberDialog, metaDetailsOn, phoneAppOn, type NumberWay } from './connect-number-dialog';
import { ConnectPhoneAppDialog } from './connect-phone-app-dialog';
import { ConnectUnofficialDialog } from './connect-unofficial-dialog';
import { EmbeddedSignupButton } from './embedded-signup-button';

/**
 * Everything that can add a number, as far as it is switched on: the buttons, and the windows they open. The
 * windows are apart, because the buttons may go as soon as there is a number.
 */
export function useConnectNumber(onClosed?: () => void): {
  buttons: JSX.Element;
  windows: JSX.Element;
  /** Also while that is not known yet. */
  canAdd: boolean;
  /** People need only their phone for it. */
  needsPhone: boolean;
  isLoading: boolean;
} {
  const [adding, setAdding] = useState<'choose' | NumberWay | null>(null);
  const { data: config, isPending: isLoading } = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  const metaOn = !!config?.embeddedSignup.enabled && !!config.embeddedSignup.metaAppId;
  const threeSixtyOn = !!config?.threeSixtyDialog.enabled;
  const qrOn = !!config?.unofficial.enabled;
  const phoneOn = phoneAppOn(config);
  const detailsOn = !isLoading && metaDetailsOn(config);

  // A single way needs no window to choose it.
  const onlyOne = !detailsOn && !threeSixtyOn && qrOn !== phoneOn;
  // There is more than one way, so a window explains which is for whom.
  const chooser = (
    <Button variant={metaOn && !phoneOn ? 'outline' : 'default'} onClick={() => setAdding(!onlyOne ? 'choose' : qrOn ? 'qr' : 'phone-app')}>
      <Plus className="h-4 w-4" /> Connect a number
    </Button>
  );
  const close = (): void => {
    setAdding(null);
    onClosed?.();
  };

  return {
    canAdd: isLoading || metaOn || threeSixtyOn || qrOn || phoneOn || detailsOn,
    needsPhone: qrOn || phoneOn,
    isLoading,
    buttons: phoneOn ? (
      chooser
    ) : (
      <div className="flex flex-wrap gap-2">
        {metaOn && (
          <EmbeddedSignupButton
            metaAppId={config.embeddedSignup.metaAppId}
            graphApiVersion={config.embeddedSignup.graphApiVersion}
          />
        )}
        {threeSixtyOn && !qrOn && <Connect360DialogButton />}
        {qrOn && chooser}
        {detailsOn && !qrOn && (
          <Button variant={metaOn || threeSixtyOn ? 'outline' : 'default'} onClick={() => setAdding('manual')}>
            <Plus className="h-4 w-4" /> Add with Meta details
          </Button>
        )}
      </div>
    ),
    windows: (
      <>
        {adding === 'manual' && <AddNumberDialog open onOpenChange={(open) => !open && close()} />}
        {adding === 'qr' && (
          <ConnectUnofficialDialog onClose={close} onSafer={phoneOn ? () => setAdding('phone-app') : undefined} />
        )}
        {adding === 'choose' && config && <ConnectNumberDialog config={config} onChoose={setAdding} onClose={close} />}
        {adding === 'phone-app' && <ConnectPhoneAppDialog onClose={close} />}
      </>
    ),
  };
}
