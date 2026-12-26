'use client';

import { useEffect, useState } from 'react';

export type SdkState = 'loading' | 'ready' | 'failed';

let loading: Promise<void> | null = null;

/** One script for the whole page, however many buttons ask for it. */
function loadSdk(appId: string, version: string): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB?.init({ appId, cookie: true, xfbml: false, version });
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://connect.facebook.net/en_US/sdk.js';
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => {
      script.remove();
      loading = null; // the next try starts over
      reject(new Error('blocked or offline'));
    };
    document.body.appendChild(script);
  });
  return loading;
}

/**
 * Loads Meta's Facebook JS SDK on demand. Only call this in a component that is shown when signing up
 * with Meta is actually offered: the SDK is about 70 KB, and tells Meta who visits.
 */
export function useFacebookSdk(appId: string, version: string): SdkState {
  const [state, setState] = useState<SdkState>('loading');
  useEffect(() => {
    if (!appId) return;
    let gone = false;
    const set = (next: SdkState) => (): void => {
      if (!gone) setState(next);
    };
    loadSdk(appId, version).then(set('ready'), set('failed'));
    return () => {
      gone = true;
    };
  }, [appId, version]);
  return state;
}

declare global {
  interface Window {
    FB?: {
      init: (params: { appId: string; cookie?: boolean; xfbml?: boolean; version: string }) => void;
      login: (
        cb: (response: FbLoginResponse) => void,
        options: {
          config_id: string;
          response_type: 'code';
          override_default_response_type: boolean;
          extras?: Record<string, unknown>;
        },
      ) => void;
    };
    fbAsyncInit?: () => void;
  }
}

export interface FbLoginResponse {
  authResponse?: {
    code: string;
    userID?: string;
  } | null;
  status: 'connected' | 'not_authorized' | 'unknown';
}
