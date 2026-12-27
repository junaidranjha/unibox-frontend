'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Shield, TriangleAlert, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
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
  startOnTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Problem } from '@/components/ui/problem';
import { numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { phoneWithCountry, required } from '@/lib/forms';
import { useStepFocus } from '@/lib/hooks/use-step-focus';
import { useNumberName, useNumbers } from '@/lib/hooks/use-inbox-data';
import { numberName } from '@/lib/number-name';
import { phoneWith } from '@/lib/phone-app';
import { formatPhone } from '@/lib/utils';
import type { WhatsAppNumber } from '@/types/api';

const schema = z.object({
  displayName: required('Give the number a name'),
  displayPhone: phoneWithCountry,
});
type FormValues = z.infer<typeof schema>;

interface Props {
  onClose: () => void;
  /** Link this number again. Without it, the dialog adds a new number. */
  number?: WhatsAppNumber;
  /** Goes to the way that WhatsApp allows, where there is one. */
  onSafer?: () => void;
}

/**
 * Link a phone by scanning a code in WhatsApp > Linked devices. WhatsApp does not allow it, so nobody sees a
 * code before they accepted that the number may be blocked. The server checks it too, once for each number.
 */
export function ConnectUnofficialDialog({ number, onSafer, onClose }: Props): JSX.Element {
  const [added, setAdded] = useState<WhatsAppNumber | null>(null);
  const [isAccepted, setAccepted] = useState(false);
  const [isReading, setReading] = useState(true);
  const numbers = useNumbers().data;
  const linking = number ?? added;
  const isAsked = isReading && !added && number?.qrRiskAccepted !== true;
  const title = useStepFocus(`${isAsked} ${!!added}`);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent onOpenAutoFocus={isAsked ? startOnTitle : undefined}>
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="outline-none">
            {isAsked ? 'Read this before you scan a code' : number ? `Connect ${numberName(number, numbers)}` : 'Connect with a QR code'}
          </DialogTitle>
          <DialogDescription>
            {isAsked
              ? 'WhatsApp does not allow connecting other programs this way. Some people lose their number.'
              : number
              ? `Use the phone ${phoneWith(number) ?? 'that uses this number'}. All its chats stay here.`
              : 'Works with WhatsApp and WhatsApp Business on your phone.'}
          </DialogDescription>
        </DialogHeader>
        {isAsked ? (
          <Risk
            isAccepted={isAccepted}
            onAccept={setAccepted}
            onGoOn={() => setReading(false)}
            onSafer={onSafer}
            onCancel={onClose}
          />
        ) : linking ? (
          <LinkPhone number={linking} again={!!number} acceptsRisk={isAccepted || undefined} onClose={onClose} />
        ) : (
          <NewNumber onAdded={setAdded} onBack={() => setReading(true)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

const RISKS: Array<[LucideIcon, string, string]> = [
  [
    TriangleAlert,
    'WhatsApp can block the number, for some time or for good',
    'Then it stops working in WhatsApp everywhere, also on your phone. We cannot prevent it, and we cannot undo it.',
  ],
  [
    Users,
    'What makes it more likely',
    'Writing to many people who do not know you, sending the same text again and again, or using a new number.',
  ],
  [
    Shield,
    'Do not use a number you cannot do without',
    'Your main business number belongs on the official connection, which WhatsApp allows.',
  ],
];

function Risk({
  isAccepted,
  onAccept,
  onGoOn,
  onSafer,
  onCancel,
}: {
  isAccepted: boolean;
  onAccept: (isAccepted: boolean) => void;
  onGoOn: () => void;
  onSafer?: () => void;
  onCancel: () => void;
}): JSX.Element {
  return (
    <>
      <ul className="space-y-4 text-[13px]">
        {RISKS.map(([Icon, title, text]) => (
          <li key={title} className="flex gap-3">
            <Icon className="soft mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
            <span className="min-w-0">
              <b className="block font-semibold">{title}</b>
              <span className="soft block text-pretty">{text}</span>
            </span>
          </li>
        ))}
      </ul>
      <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium">
        <input
          type="checkbox"
          className="h-4 w-4 flex-none touch:h-5 touch:w-5"
          checked={isAccepted}
          onChange={(e) => onAccept(e.target.checked)}
        />
        I understand that WhatsApp may block this number
      </label>
      <DialogFooter>
        {!onSafer && (
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button variant={onSafer ? 'outline' : 'default'} disabled={!isAccepted} onClick={onGoOn}>
          Continue with a QR code
        </Button>
        {onSafer && <Button onClick={onSafer}>Use WhatsApp Business instead</Button>}
      </DialogFooter>
    </>
  );
}

function NewNumber({
  onAdded,
  onBack,
}: {
  onAdded: (number: WhatsAppNumber) => void;
  onBack: () => void;
}): JSX.Element {
  const qc = useQueryClient();
  const form = useForm<FormValues>({ resolver: zodResolver(schema) });
  const { errors } = form.formState;
  const connect = useMutation({
    mutationFn: (v: FormValues) => numbersApi.connectUnofficial({ ...v, acceptsRisk: true }),
    onSuccess: (number) => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
      onAdded(number);
    },
  });

  return (
    <form
      className="space-y-3"
      onChange={() => connect.isError && connect.reset()}
      onSubmit={form.handleSubmit((v) => connect.mutate(v))}
    >
      <Field
        id="displayName"
        label="Name for your team"
        placeholder="For example, Support"
        error={errors.displayName?.message}
        {...form.register('displayName')}
      />
      <Field
        id="displayPhone"
        label="Phone number with country code"
        type="tel"
        placeholder="+1 415 555 0123"
        hint="It must be the number of the phone you are going to link."
        error={errors.displayPhone?.message}
        {...form.register('displayPhone')}
      />
      {connect.error && <Problem>{apiErrorMessage(connect.error, 'The number was not added. Try again.')}</Problem>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" busy={connect.isPending}>
          {connect.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Continue
        </Button>
      </DialogFooter>
    </form>
  );
}

function LinkPhone({
  number,
  again,
  acceptsRisk,
  onClose,
}: {
  number: WhatsAppNumber;
  again: boolean;
  acceptsRisk?: true;
  onClose: () => void;
}): JSX.Element {
  const qc = useQueryClient();
  const key = ['unofficial-connection', number.id];
  const [pairingCode, setPairingCode] = useState<string | null>(null);

  const start = useMutation({
    mutationFn: () => numbersApi.reconnect(number.id, acceptsRisk),
    onMutate: () => setPairingCode(null),
    onSuccess: (status) => qc.setQueryData(key, status),
  });
  // A number that was just added is already being linked.
  const { mutate: startLinking } = start;
  const started = useRef(false);
  useEffect(() => {
    if (again && !started.current) startLinking();
    started.current = true;
  }, [again, startLinking]);

  const polling = again ? start.isSuccess : !start.isPending;
  const { data: status, isError } = useQuery({
    queryKey: key,
    queryFn: () => numbersApi.connectionStatus(number.id),
    enabled: polling,
    gcTime: 0, // an old answer must not count for the next try
    refetchInterval: (query) => (query.state.data?.connected ? false : 2500),
  });

  const name = useNumberName(number);
  const connected = polling && !!status?.connected;
  const finish = useRef(onClose);
  finish.current = onClose;
  useEffect(() => {
    if (!connected) return;
    toast.success(`${name} is connected`);
    void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
    finish.current();
  }, [connected, name, qc]);

  const pairing = useMutation({
    mutationFn: () => numbersApi.requestPairingCode(number.id, number.displayPhone.replace(/\D/g, '')),
    onSuccess: (res) => setPairingCode(res.pairingCode),
    onError: (err) => toast.error(apiErrorMessage(err, 'No code arrived. Try again.')),
  });

  const wrongPhone = status?.problem === 'WRONG_PHONE';
  const problem = start.isError
    ? apiErrorMessage(start.error, 'Connecting did not start. Try again.')
    : wrongPhone
      ? `That was a different phone, so it was not linked. Use the one with ${formatPhone(number.displayPhone)}. If this number was typed wrong, delete it and add it again.`
      : ['failed', 'action_required', 'disconnected'].includes(status?.status ?? '')
        ? 'WhatsApp stopped the connection. Try again.'
        : isError
          ? 'The connection cannot be checked right now. Try again.'
          : null;

  if (problem && !start.isPending) {
    return (
      <>
        <div className="flex items-start gap-2.5 rounded-xl bg-[var(--bad-fill)] p-3.5 text-[13px]" role="alert">
          <TriangleAlert className="mt-px h-4 w-4 shrink-0 text-[var(--bad)]" aria-hidden="true" />
          {problem}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={() => start.mutate()}>Try again</Button>
        </DialogFooter>
      </>
    );
  }

  const qr = start.isPending ? null : status?.qrCode;
  return (
    <>
      <div className="flex flex-col items-center gap-4">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt="QR code to scan with WhatsApp" className="h-56 w-56 rounded-xl border bg-white p-2" />
        ) : (
          <div
            className="soft flex h-56 w-56 flex-col items-center justify-center gap-2 rounded-xl border text-[13px]"
            role="status"
          >
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            {status?.status === 'authenticating' ? 'Connecting your phone…' : 'Getting your code…'}
          </div>
        )}
        <ol className="list-decimal space-y-1 pl-5 text-[13px]">
          <li>Open WhatsApp on that phone.</li>
          <li>Go to Settings, then Linked devices, then Link a device.</li>
          <li>{pairingCode ? 'Choose “Link with phone number” and type the code below.' : 'Scan this code.'}</li>
        </ol>
        {pairingCode && (
          <output className="digits select-all text-xl font-bold tracking-[0.18em]">{pairingCode}</output>
        )}
      </div>
      <DialogFooter className="sm:justify-between">
        <Button variant="ghost" disabled={!qr} busy={pairing.isPending} onClick={() => pairing.mutate()}>
          {pairingCode ? 'Get a new code' : 'Can’t scan? Get a code to type'}
        </Button>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </>
  );
}
