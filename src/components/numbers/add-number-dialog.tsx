'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Problem } from '@/components/ui/problem';
import { SupportLink } from '@/components/ui/support-link';
import { configApi, numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { APP_NAME } from '@/lib/brand';
import { phoneWithCountry, required } from '@/lib/forms';
import { useSubmitOnce } from '@/lib/hooks/use-submit-once';
import type { WhatsAppNumber } from '@/types/api';
import { FinishWithMeta } from './connect-meta-dialog';
import { MetaDetailsHelp } from './meta-details-help';

const metaId = (what: string) => required(`Enter the ${what}`).regex(/^\d+$/, 'This is a number, without spaces');
const schema = z.object({
  displayName: required('Give the number a name'),
  displayPhone: phoneWithCountry,
  phoneNumberId: metaId('phone number ID'),
  wabaId: metaId('account ID'),
  accessToken: required('Enter the access token', 2000),
});
type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddNumberDialog({ open, onOpenChange }: Props): JSX.Element {
  const [added, setAdded] = useState<WhatsAppNumber | null>(null);
  const close = (): void => {
    setAdded(null);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent>
        {added ? (
          <FinishWithMeta number={added} isNextStep onClose={close} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Connect a WhatsApp number</DialogTitle>
              <DialogDescription>
                For a number on WhatsApp’s Business Platform, which works without the phone app.
              </DialogDescription>
            </DialogHeader>
            {/* Gone when the dialog closes, and the access token with it. */}
            <MetaDetails
              onAdded={(number) => {
                if (!number.isConnected) return setAdded(number);
                toast.success('Number connected');
                close();
              }}
              onClose={close}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MetaDetails({
  onAdded,
  onClose,
}: {
  onAdded: (number: WhatsAppNumber) => void;
  onClose: () => void;
}): JSX.Element {
  const qc = useQueryClient();
  const { data: config } = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  const appId = config?.embeddedSignup.metaAppId;
  const form = useForm<FormValues>({ resolver: zodResolver(schema) });
  const { errors } = form.formState;

  const connect = useMutation({
    mutationFn: numbersApi.create,
    onSuccess: (number) => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
      onAdded(number);
    },
  });
  const submit = useSubmitOnce(connect);

  return (
    <form
      className="space-y-3"
      onChange={() => connect.isError && connect.reset()} // it was about what was typed before
      onSubmit={form.handleSubmit(submit)}
    >
      <p className="rounded-xl border px-3.5 py-2.5 text-pretty text-[13px]">
        <b className="font-semibold">Only if your business at Meta was given access to {APP_NAME}’s app</b>
        {appId && (
          <>
            {' '}
            <span className="whitespace-nowrap">(app ID {appId})</span>
          </>
        )}
        . If you do not see that app at Meta, contact us at <SupportLink /> before you go on.
      </p>
      <Field
        id="displayName"
        label="Name for your team"
        placeholder="For example, Sales"
        error={errors.displayName?.message}
        {...form.register('displayName')}
      />
      <Field
        id="displayPhone"
        label="Phone number with country code"
        type="tel"
        placeholder="+1 415 555 0123"
        error={errors.displayPhone?.message}
        {...form.register('displayPhone')}
      />
      <MetaDetailsHelp appId={appId} />
      <Field
        id="phoneNumberId"
        label="Phone number ID"
        inputMode="numeric"
        error={errors.phoneNumberId?.message}
        {...form.register('phoneNumberId')}
      />
      <Field
        id="wabaId"
        label="WhatsApp Business account ID"
        inputMode="numeric"
        error={errors.wabaId?.message}
        {...form.register('wabaId')}
      />
      <Field
        id="accessToken"
        label="Access token"
        type="password"
        autoComplete="off"
        hint="From a system user, so that it does not run out"
        error={errors.accessToken?.message}
        {...form.register('accessToken')}
      />
      {connect.error && <Problem>{apiErrorMessage(connect.error, 'The number was not added. Try again.')}</Problem>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" busy={connect.isPending}>
          {connect.isPending && <Loader2 className="animate-spin" />}
          Connect
        </Button>
      </DialogFooter>
    </form>
  );
}
