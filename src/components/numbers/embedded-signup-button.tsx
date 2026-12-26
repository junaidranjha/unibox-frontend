'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { META_CONFIGURATION_ID, useEmbeddedSignup } from '@/lib/hooks/use-embedded-signup';

interface Props {
  metaAppId: string;
  graphApiVersion: string;
}

/**
 * Connects a number that is not in any WhatsApp app, through Meta's Embedded Signup. Only rendered when
 * the backend has the feature on. Numbers in the WhatsApp Business app: see ConnectPhoneAppDialog.
 */
export function EmbeddedSignupButton({ metaAppId, graphApiVersion }: Props): JSX.Element | null {
  const { sdk, launch } = useEmbeddedSignup({ metaAppId, graphApiVersion, phoneApp: false });
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const connect = useMutation({
    mutationFn: numbersApi.embeddedSignup,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
      toast.success('Number connected');
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'The number was not connected. Try again.')),
  });

  if (!META_CONFIGURATION_ID) return null;

  async function start(): Promise<void> {
    if (sdk === 'failed') {
      toast.error('Meta’s sign-in did not load. An ad blocker may stop it. Allow it, then reload this page.');
      return;
    }
    setOpen(true);
    const result = await launch();
    setOpen(false);
    if ('problem' in result) toast.error(result.problem);
    else if (!result.phoneNumberId) toast.error('Meta did not say which number you chose. Start again.');
    else connect.mutate({ ...result, phoneNumberId: result.phoneNumberId });
  }

  const busy = sdk === 'loading' || open || connect.isPending;
  return (
    <Button onClick={() => void start()} disabled={busy}>
      {busy && <Loader2 className="animate-spin" />}
      Connect with WhatsApp
    </Button>
  );
}
