'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import { useFocusOnMount } from '@/lib/hooks/use-focus-on-mount';
import { useNumberName, useNumbers } from '@/lib/hooks/use-inbox-data';
import { isDoubted, outageOf } from '@/lib/number-problems';
import { formatPhone } from '@/lib/utils';
import type { MetaProblem, WhatsAppNumber } from '@/types/api';
import { MetaDetailsHelp } from './meta-details-help';

/** Connect a number with typed-in Meta details again. */
export function ConnectMetaDialog({ number, onClose }: { number: WhatsAppNumber; onClose: () => void }): JSX.Element {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        // Not before the dialog has kept what to return to.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector('h2')?.focus();
        }}
        // Its Reconnect button is gone once it is connected.
        returnFocus={(opener) =>
          opener ??
          document.querySelector<HTMLElement>(`[data-menu-of="${number.id}"]`) ??
          document.getElementById('message-text')
        }
      >
        <FinishWithMeta number={number} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}

const WHAT_THE_TOKEN_NEEDS =
  'Its system user needs full control of the WhatsApp account, and the token needs the permissions listed below. Make a new token and paste it here.';

type TokenProblem = Exclude<MetaProblem, 'UNCONFIRMED'>;

/** Why Meta does not send us the messages. `pasted` is for a token that was pasted here a moment ago. */
function tokenProblem(problem: TokenProblem, pasted: boolean): React.ReactNode {
  if (problem === 'OTHER_APP') {
    return (
      <>
        {pasted ? 'This token does not work either. It' : 'This access token'} was made for another Meta app, so Meta
        sends the messages there. Only a business that was given access to {APP_NAME}’s app can make a token for it. If
        yours was not, contact us at <SupportLink /> first.
      </>
    );
  }
  if (problem === 'META_REFUSED') {
    return `${pasted ? 'Meta refused this token too.' : 'Meta did not allow it with this access token.'} ${WHAT_THE_TOKEN_NEEDS}`;
  }
  return pasted
    ? 'Meta refused this token too. Check that you copied all of it, or make a new one.'
    : 'Meta no longer accepts the access token. Make a new one and paste it here.';
}

/** Asks Meta to send us the messages of this number, and says what is left to do when it does not. */
export function FinishWithMeta({
  number: given,
  isNextStep = false,
  onClose,
}: {
  number: WhatsAppNumber;
  /** It replaces what was in a dialog that is already open. */
  isNextStep?: boolean;
  onClose: () => void;
}): JSX.Element {
  const qc = useQueryClient();
  const { data: config } = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  // It can also become connected by itself, when a first message arrives.
  const number = useNumbers().data?.find((n) => n.id === given.id) ?? given;
  const name = useNumberName(number);
  const title = useFocusOnMount<HTMLHeadingElement>(isNextStep);
  const field = useRef<HTMLInputElement>(null);
  const [token, setToken] = useState('');
  // Stays while Meta is asked again, so that the field does not go away. Null: Meta accepts the one we have.
  const [asksToken, setAsksToken] = useState<TokenProblem | null>();
  // It worked until Meta stopped accepting its token, so this is not the end of adding it.
  const [worked] = useState(given.metaLink === 'TOKEN_REFUSED');
  // It looked connected all the time, and only a message can show that it works again.
  const [isUnproven] = useState(isDoubted(outageOf(given)));

  const check = useMutation({
    mutationFn: async (accessToken: string) => {
      if (accessToken) await numbersApi.update(number.id, { accessToken });
      return numbersApi.reconnect(number.id);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] }),
  });
  const { mutate: checkNow } = check;
  const started = useRef(false);
  useEffect(() => {
    if (!started.current) checkNow('');
    started.current = true;
  }, [checkNow]);

  const connected = check.data?.connected || (number.isConnected && !isUnproven);
  const problem = connected ? undefined : (check.data?.problem as MetaProblem | undefined);
  const refused = problem && problem !== 'UNCONFIRMED' ? problem : undefined;
  if (problem && asksToken !== (refused ?? null)) setAsksToken(refused ?? null);
  const pasted = !!check.variables;
  // The same element as long as it says the same, or it would scroll into view at every key.
  const whyRefused = useMemo(() => refused && tokenProblem(refused, pasted), [refused, pasted]);
  useEffect(() => {
    if (connected) title.current?.focus(); // what was used last may be gone
  }, [connected, title]);
  const phone = formatPhone(number.displayPhone);

  return (
    <>
      <DialogHeader>
        <DialogTitle ref={title} tabIndex={-1} className="outline-none">
          {connected
            ? `${name} is connected${isUnproven ? ' again' : ''}`
            : `${worked ? 'Renew access for' : isUnproven ? 'Reconnect' : 'Finish connecting'} ${name}`}
        </DialogTitle>
        <DialogDescription>
          {connected
            ? isUnproven
              ? 'It stays marked red until a message arrives. Send a test message to be sure.'
              : 'New messages arrive in the inbox from now on.'
            : worked
              ? `${asksToken === null ? 'The new token is saved.' : 'It needs a new access token from Meta.'} All its chats stay here.`
              : isUnproven
                ? 'We ask Meta again to send its messages here. All its chats stay here.'
                : 'The number is saved. Meta must also send its messages here.'}
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (connected) onClose();
          else if (!check.isPending) {
            checkNow(token.trim(), {
              onSuccess: (answer) => {
                setToken('');
                if (answer.problem && answer.problem !== 'UNCONFIRMED') field.current?.focus();
              },
            });
          }
        }}
      >
        <div role="status" className="space-y-3 text-[13px] empty:hidden">
          {check.isPending && (
            <p className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Asking Meta…
            </p>
          )}
          {!check.isPending && connected && !worked && !isUnproven && (
            <p className="text-pretty">
              <b className="font-semibold">Next:</b> to let agents answer its chats, press “…” next to the number, then
              “Choose who can use it”.
            </p>
          )}
          {!check.isPending && problem === 'UNCONFIRMED' && (
            <>
              <p>One step is left, to be sure that messages arrive here.</p>
              <ol className="ml-4 list-decimal space-y-1">
                <li>
                  With another phone, send a WhatsApp message to{' '}
                  {phone ? <b className="digits whitespace-nowrap font-semibold">{phone}</b> : 'this number'}.
                </li>
                <li>Wait a few seconds. This window then says that it is connected.</li>
              </ol>
              <p className="soft text-pretty">
                Nothing after a minute? The token was probably made for another Meta app than {APP_NAME}’s.
              </p>
            </>
          )}
        </div>
        {!check.isPending && refused && <Problem>{whyRefused}</Problem>}
        {!check.isPending && !connected && check.isError && (
          <Problem>{apiErrorMessage(check.error, `${APP_NAME} did not answer. Try again in a moment.`)}</Problem>
        )}
        {!connected && asksToken && (
          <>
            <Field
              ref={field}
              id="newAccessToken"
              label="New access token"
              type="password"
              autoComplete="off"
              maxLength={2000}
              readOnly={check.isPending}
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
                if (check.isError) check.reset();
              }}
            />
            {/* Its steps need our app, which this person may not see at Meta. */}
            <MetaDetailsHelp
              key={asksToken}
              token
              folded={asksToken === 'OTHER_APP'}
              appId={config?.embeddedSignup.metaAppId}
            />
          </>
        )}
        <DialogFooter>
          {connected ? (
            <Button type="submit">Done</Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={onClose}>
                Do this later
              </Button>
              <Button type="submit" disabled={!!asksToken && !token.trim() && !check.isPending} busy={check.isPending}>
                {asksToken ? 'Save and check' : 'Check again'}
              </Button>
            </>
          )}
        </DialogFooter>
      </form>
    </>
  );
}
