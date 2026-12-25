'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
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
import { numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { phoneWithCountry, required } from '@/lib/forms';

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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect a WhatsApp number</DialogTitle>
          <DialogDescription>You find these in your Meta WhatsApp Business account.</DialogDescription>
        </DialogHeader>
        {/* Gone when the dialog closes, and the access token with it. */}
        <MetaDetails onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function MetaDetails({ onClose }: { onClose: () => void }): JSX.Element {
  const qc = useQueryClient();
  const form = useForm<FormValues>({ resolver: zodResolver(schema) });
  const { errors } = form.formState;

  const connect = useMutation({
    mutationFn: numbersApi.create,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
      toast.success('Number connected');
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'The number was not added. Try again.')),
  });

  return (
    <form className="space-y-3" onSubmit={form.handleSubmit((v) => connect.mutate(v))}>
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
        error={errors.accessToken?.message}
        {...form.register('accessToken')}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={connect.isPending}>
          Connect
        </Button>
      </DialogFooter>
    </form>
  );
}
