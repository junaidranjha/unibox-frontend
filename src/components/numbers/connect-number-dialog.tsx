'use client';

import { ChevronRight, KeyRound, QrCode, Smartphone, type LucideIcon } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { PublicConfig } from '@/lib/api/endpoints';
import { APP_NAME } from '@/lib/brand';
import { META_CONFIGURATION_ID } from '@/lib/hooks/use-embedded-signup';
import { Connect360DialogButton } from './connect-360dialog-button';

export type NumberWay = 'phone-app' | 'qr' | 'manual';

/** Whether numbers can be connected that stay in the WhatsApp Business app on a phone. */
export const phoneAppOn = (config: PublicConfig | undefined): boolean =>
  !!config?.coexistence?.enabled && !!META_CONFIGURATION_ID;

/**
 * Choose how to connect a number. Shown once there is more to choose than a form to fill in.
 *
 * Meta's signup for a number that is in no WhatsApp app is not offered here: it takes the number out of
 * the phone, and we do not register it yet, so it could not send.
 */
export function ConnectNumberDialog({
  config,
  onChoose,
  onClose,
}: {
  config: PublicConfig;
  onChoose: (way: NumberWay) => void;
  onClose: () => void;
}): JSX.Element {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect a number</DialogTitle>
          <DialogDescription>How do you want to use this number?</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Way
            icon={Smartphone}
            title="Use it next to WhatsApp Business on your phone"
            text={`Keep answering in the app. The same chats also work in ${APP_NAME}, for your whole team. Not for the personal WhatsApp app.`}
            onClick={() => onChoose('phone-app')}
          />
          {config.unofficial.enabled && (
            <Way
              icon={QrCode}
              title="Connect with a QR code"
              text="Link a phone the way you link WhatsApp Web."
              onClick={() => onChoose('qr')}
            />
          )}
        </div>
        {config.threeSixtyDialog.enabled && <Connect360DialogButton />}
        <div className="border-t pt-4">
          <Way
            icon={KeyRound}
            title="Advanced: add with Meta details"
            text="For people who already have the IDs and an access token from Meta."
            onClick={() => onChoose('manual')}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Way({
  icon: Icon,
  title,
  text,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      className="group flex !items-center gap-3 !py-3"
      onClick={onClick}
    >
      <Icon className="soft h-4 w-4 flex-none" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold">{title}</span>
        <span className="soft block text-pretty text-[13px]">{text}</span>
      </span>
      <ChevronRight className="soft h-4 w-4 flex-none" aria-hidden="true" />
    </button>
  );
}
