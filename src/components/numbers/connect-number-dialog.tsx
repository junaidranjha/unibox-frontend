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

/** Whether a number can be added with typed-in Meta details. Also when the settings did not load. */
export const metaDetailsOn = (config: PublicConfig | undefined): boolean => config?.metaDetails?.enabled ?? true;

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
          {phoneAppOn(config) && (
            <Way
              icon={Smartphone}
              title="Use it next to WhatsApp Business on your phone"
              text={`Keep answering in the app. The same chats also work in ${APP_NAME}, for your whole team. Not for the personal WhatsApp app.`}
              onClick={() => onChoose('phone-app')}
            />
          )}
          {config.unofficial.enabled && (
            <Way
              icon={QrCode}
              title="Connect with a QR code"
              text="For a number in WhatsApp on a phone. Link it the way you link WhatsApp Web."
              onClick={() => onChoose('qr')}
            />
          )}
        </div>
        {config.threeSixtyDialog.enabled && <Connect360DialogButton />}
        {metaDetailsOn(config) && (
          <div className="border-t pt-4">
            <Way
              icon={KeyRound}
              title="Advanced: add with Meta details"
              text={`For a number on WhatsApp’s Business Platform, without the phone app. Only if your business at Meta was given access to ${APP_NAME}’s app. You need two IDs and an access token.`}
              onClick={() => onChoose('manual')}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function Way({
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
