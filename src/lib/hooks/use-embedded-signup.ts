'use client';

import { useCallback } from 'react';
import { explainProblem, type SignupMessage } from '@/lib/signup-problems';
import { useFacebookSdk, type FbLoginResponse, type SdkState } from './use-facebook-sdk';

/** Without it Meta's window cannot open. */
export const META_CONFIGURATION_ID = process.env.NEXT_PUBLIC_META_CONFIGURATION_ID ?? '';

/** The code and the ids come from two places, in any order. */
const IDS_WITHIN_MS = 4_000;

export type SignupResult =
  | { code: string; wabaId: string; phoneNumberId?: string }
  /** `isError` is false when the person closed Meta's window themselves. */
  | { problem: string; isError: boolean };

const isFinished = (message: SignupMessage | null): boolean => !!message?.event?.startsWith('FINISH');

/**
 * Opens Meta's Embedded Signup window, version 5:
 * https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/version-5
 * The ids it returns only say where to look: the server checks them with Meta.
 */
export function useEmbeddedSignup({
  metaAppId,
  graphApiVersion,
  phoneApp,
}: {
  metaAppId: string;
  graphApiVersion: string;
  /** For numbers that stay in the WhatsApp Business app. Otherwise Meta does not offer that. */
  phoneApp: boolean;
}): { sdk: SdkState; launch: () => Promise<SignupResult> } {
  const sdk = useFacebookSdk(metaAppId, graphApiVersion);
  const launch = useCallback(async (): Promise<SignupResult> => {
    let latest: SignupMessage | null = null;
    let onFinished: (() => void) | undefined;
    function onMessage(evt: MessageEvent): void {
      if (!/^https:\/\/([\w-]+\.)*facebook\.com$/.test(evt.origin)) return;
      let message: SignupMessage | null;
      try {
        message = typeof evt.data === 'string' ? JSON.parse(evt.data) : evt.data;
      } catch {
        return;
      }
      if (message?.type !== 'WA_EMBEDDED_SIGNUP') return;
      latest = message;
      if (isFinished(message)) onFinished?.();
    }
    // Until Meta's window is done, even if ours was closed: someone who finishes there is linked at Meta.
    window.addEventListener('message', onMessage);
    try {
      const response = await new Promise<FbLoginResponse | null>((resolve) => {
        if (!window.FB) return resolve(null);
        window.FB.login(resolve, {
          config_id: META_CONFIGURATION_ID,
          response_type: 'code',
          override_default_response_type: true,
          extras: {
            version: 'v5',
            ...(phoneApp ? {} : { features: [{ name: 'whatsapp_business_app_onboarding', enabled: false }] }),
          },
        });
      });
      const code = response?.authResponse?.code;
      if (code && !isFinished(latest)) {
        await new Promise<void>((resolve) => {
          onFinished = resolve;
          setTimeout(resolve, IDS_WITHIN_MS);
        });
      }
      const message = latest as SignupMessage | null;
      if (!code || !isFinished(message)) return { problem: explainProblem(message), isError: !!message?.data?.error_code };
      const wabaId = message?.data?.messaging_account_ids?.[0] ?? message?.data?.waba_id;
      if (!wabaId) return { problem: 'Meta did not say which account this is. Nothing was connected. Start again.', isError: true };
      return { code, wabaId, phoneNumberId: message?.data?.phone_number_id };
    } finally {
      window.removeEventListener('message', onMessage);
    }
  }, [phoneApp]);

  return { sdk, launch };
}
