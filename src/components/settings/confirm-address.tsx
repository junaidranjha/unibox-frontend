'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { SectionRow } from '@/components/dashboard/section';
import { Button } from '@/components/ui/button';
import { meApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import type { Me } from '@/types/api';

/** Nobody gets alerts by email before they confirmed that the address is theirs. */
export function ConfirmAddress({ me: { email, emailLinkSentAt, role } }: { me: Me }): JSX.Element {
  const qc = useQueryClient();
  const send = useMutation({
    mutationFn: meApi.sendEmailLink,
    onSuccess: () => toast.success(`Sent to ${email}`),
    onError: (err) => toast.error(apiErrorMessage(err, 'We do not know if the email went out. Look in your mailbox.')),
    onSettled: () => qc.invalidateQueries({ queryKey: ['me'] }),
  });
  const address = <span className="font-medium [overflow-wrap:anywhere]">{email}</span>;
  return (
    <SectionRow className="flex-wrap gap-y-2.5">
      <Mail className="h-4 w-4 flex-none text-[var(--bad)]" aria-hidden="true" />
      <span className="min-w-0 flex-1 basis-60 text-pretty" role="status">
        <b className="block font-semibold">We can’t email you yet</b>
        <span className="soft">
          {emailLinkSentAt ? (
            <>Open the link we sent to {address} and confirm there. Not there? Look in your spam folder.</>
          ) : (
            <>
              Confirm {address}, and we email you when customers wait
              {role === 'AGENT' ? '' : ' or a number stops working'}.
            </>
          )}
        </span>
      </span>
      <Button variant="outline" busy={send.isPending} onClick={() => send.mutate()}>
        {send.isPending && <Loader2 className="animate-spin" />}
        {emailLinkSentAt ? 'Send it again' : 'Send the link'}
      </Button>
    </SectionRow>
  );
}
