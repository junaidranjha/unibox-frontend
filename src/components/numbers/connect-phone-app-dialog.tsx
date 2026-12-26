'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Info,
  Loader2,
  MessageCircle,
  Smartphone,
  TriangleAlert,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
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
import { Problem } from '@/components/ui/problem';
import { configApi, numbersApi, type PublicConfig } from '@/lib/api/endpoints';
import { apiErrorMessage, apiErrorStatus } from '@/lib/api/errors';
import { APP_NAME } from '@/lib/brand';
import { useEmbeddedSignup } from '@/lib/hooks/use-embedded-signup';
import { useNumberName, useNumbers } from '@/lib/hooks/use-inbox-data';
import { useStepFocus } from '@/lib/hooks/use-step-focus';
import { numberName } from '@/lib/number-name';
import { isDoubted, outageOf } from '@/lib/number-problems';
import { importStatus, namesText, phoneWith, whyUnlinked } from '@/lib/phone-app';
import { cn, formatPhone } from '@/lib/utils';
import type { PhoneApp, WhatsAppNumber } from '@/types/api';
import { phoneAppOn } from './connect-number-dialog';

const UNSURE = 'We don’t know if it was connected';
const LOOK_FIRST = `${APP_NAME} did not answer. Look in the list before you start again.`;

type Step =
  | { name: 'before' }
  | { name: 'meta' } // Meta's window is open
  | { name: 'connecting' }
  | { name: 'problem'; text: string }
  | { name: 'unsure' } // no answer from our server
  | { name: 'done'; saved: WhatsAppNumber };

/**
 * Connect a number that people keep using in the WhatsApp Business app on a phone. Everything it says
 * about WhatsApp is from Meta's pages; see "Used next to the phone app" in the workspace docs.
 */
export function ConnectPhoneAppDialog({
  number,
  onClose,
}: {
  /** Connect this one again. It keeps its chats. */
  number?: WhatsAppNumber;
  onClose: () => void;
}): JSX.Element {
  const { data: config } = useQuery({
    queryKey: ['public-config'],
    queryFn: configApi.get,
  });
  // Someone who only disconnected it here does not need Meta's window again.
  const [askMeta, setAskMeta] = useState(number?.phoneApp?.unlinkReason !== 'HERE');

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        // There is a lot to read before the first button, so start at the title.
        onOpenAutoFocus={startOnTitle}
      >
        {config && !phoneAppOn(config) ? (
          <Unavailable onClose={onClose} />
        ) : number && !askMeta ? (
          <Again number={number} onNeedsMeta={() => setAskMeta(true)} onClose={onClose} />
        ) : (
          config && <Signup config={config} number={number} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Unavailable({ onClose }: { onClose: () => void }): JSX.Element {
  return (
    <>
      <DialogHeader>
        <DialogTitle tabIndex={-1} className="outline-none">
          This is not available yet
        </DialogTitle>
        <DialogDescription>
          Numbers cannot be connected next to WhatsApp Business right now. The chats you have stay here.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </>
  );
}

/** It was disconnected here, so the permission from last time usually still works. */
function Again({
  number,
  onNeedsMeta,
  onClose,
}: {
  number: WhatsAppNumber;
  onNeedsMeta: () => void;
  onClose: () => void;
}): JSX.Element {
  const qc = useQueryClient();
  const name = useNumberName(number);
  const [connected, setConnected] = useState(false);
  const title = useStepFocus(connected);
  const reconnect = useMutation({
    mutationFn: () => numbersApi.reconnect(number.id),
    onSuccess: (answer) => {
      if (!answer.connected) return onNeedsMeta();
      void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
      setConnected(true);
    },
  });
  return (
    <>
      <DialogHeader>
        <DialogTitle ref={title} tabIndex={-1} className="outline-none">
          {connected ? `${name} is connected again` : `Reconnect ${name}`}
        </DialogTitle>
        <DialogDescription>
          {connected
            ? 'New messages arrive here from now on. Messages from while it was disconnected are only on the phone.'
            : 'All its chats are still here. New messages arrive again as soon as it is connected.'}
        </DialogDescription>
      </DialogHeader>
      {reconnect.isError && (
        <Problem>{apiErrorMessage(reconnect.error, 'It was not connected. Try again.')}</Problem>
      )}
      <DialogFooter>
        {connected ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button busy={reconnect.isPending} onClick={() => reconnect.mutate()}>
              {reconnect.isPending && <Loader2 className="animate-spin" />}
              Reconnect
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}

function Signup({
  config,
  number,
  onClose,
}: {
  config: PublicConfig;
  number?: WhatsAppNumber;
  onClose: () => void;
}): JSX.Element {
  const qc = useQueryClient();
  const { sdk, launch } = useEmbeddedSignup({
    ...config.embeddedSignup,
    phoneApp: true,
  });
  const numbers = useNumbers().data;
  const [step, setStep] = useState<Step>({ name: 'before' });
  const title = useStepFocus(step.name);
  // Closed meanwhile: it goes on, so the result is shown as a notice instead.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => void (gone.current = true);
  }, []);

  async function start(): Promise<void> {
    setStep({ name: 'meta' });
    const result = await launch();
    if ('problem' in result) {
      if (gone.current && result.isError) toast.error(result.problem, { duration: 15_000 });
      return setStep({ name: 'problem', text: result.problem });
    }
    setStep({ name: 'connecting' });
    try {
      const saved = await numbersApi.connectPhoneApp(result);
      qc.setQueryData<WhatsAppNumber[]>(
        ['whatsapp-numbers'],
        (all) =>
          all &&
          [...all.filter((n) => n.id !== saved.id), { ...all.find((n) => n.id === saved.id), ...saved }].sort((a, b) =>
            a.createdAt.localeCompare(b.createdAt),
          ),
      );
      if (gone.current) toast.success(`${numberName(saved, qc.getQueryData(['whatsapp-numbers']))} is connected.`);
      setStep({ name: 'done', saved });
    } catch (err) {
      // Only an answer that explains itself says for sure that nothing was connected.
      const status = apiErrorStatus(err);
      const text = status && status !== 500 ? apiErrorMessage(err, '') : '';
      if (gone.current) toast.error(text || `${UNSURE}. ${LOOK_FIRST}`, { duration: 15_000 });
      setStep(text ? { name: 'problem', text } : { name: 'unsure' });
    } finally {
      void qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
    }
  }

  const outage = number ? outageOf(number) : null;
  const [isUnproven] = useState(isDoubted(outage));
  const why = !number?.phoneApp
    ? `You keep the app and your number. One-to-one chats also work in ${APP_NAME}. Groups and calls stay on your phone.`
    : outage?.cause === 'ACCESS'
      ? 'Meta no longer accepts our access. Sign in at Meta to give it again. Your chats are safe here.'
      : isUnproven
        ? 'It looks connected, but a test message did not arrive. Your chats are safe here.'
        : whyUnlinked(number.phoneApp);

  const heading = (text: string, below?: string): JSX.Element => (
    <DialogHeader>
      <DialogTitle ref={title} tabIndex={-1} className="outline-none">
        {text}
      </DialogTitle>
      <DialogDescription className={below ? undefined : 'sr-only'}>
        {below ?? 'Use a number next to WhatsApp Business on your phone'}
      </DialogDescription>
    </DialogHeader>
  );

  switch (step.name) {
    case 'before':
      return (
        <>
          {heading(
            number
              ? `${outage?.cause === 'ACCESS' ? 'Renew access for' : 'Reconnect'} ${numberName(number, numbers)}`
              : 'Use it next to WhatsApp Business on your phone',
            `${why}${number && phoneWith(number) ? ` Use the phone ${phoneWith(number)}.` : ''}`,
          )}
          {isUnproven && (
            <p className="text-pretty text-sm">
              <b className="font-semibold">First disconnect it on that phone.</b> Open WhatsApp Business, then Settings,
              Account, Business Platform.
            </p>
          )}
          {number && (
            <p className="text-pretty text-sm">
              <b className="font-semibold">Choose to share your chats in Meta’s window.</b> Then the messages you missed
              can come here too.
            </p>
          )}
          {number ? (
            <details className="group/more text-[13px]">
              <summary className="touch-target -mx-2 inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 py-1.5 font-medium [&::-webkit-details-marker]:hidden">
                <ChevronRight
                  className="h-3.5 w-3.5 group-open/more:rotate-90 motion-safe:transition-transform"
                  aria-hidden="true"
                />
                What to know
              </summary>
              <div className="pt-2.5">
                <Facts />
              </div>
            </details>
          ) : (
            <Facts />
          )}
          {sdk === 'failed' && (
            <Problem>Meta’s sign-in did not load. An ad blocker may stop it. Allow it, then reload this page.</Problem>
          )}
          <StickyFooter>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={sdk !== 'ready'} onClick={() => void start()}>
              {sdk === 'loading' && <Loader2 className="animate-spin" />}
              Continue with Meta
            </Button>
          </StickyFooter>
        </>
      );
    case 'meta':
      return (
        <>
          {heading('Continue in Meta’s window')}
          <Working>
            <p className="text-pretty">
              Sign in there and choose your WhatsApp Business app. Keep your phone at hand: you confirm it in
              the app. Press Finish at the end.
            </p>
            <p className="soft text-pretty">
              No window? Look behind this one, or allow pop-ups for this page. To stop, close Meta’s window too.
            </p>
          </Working>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          </DialogFooter>
        </>
      );
    case 'connecting':
      return (
        <>
          {heading('Connecting your number')}
          <Working>
            <p>Checking it with Meta. This takes a few seconds.</p>
          </Working>
        </>
      );
    case 'problem':
      return (
        <>
          {heading('The number is not connected')}
          <Problem>{step.text}</Problem>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            {/* Straight to Meta's window. Browsers only allow one that opens as part of the click. */}
            <Button onClick={() => void start()}>Start again</Button>
          </DialogFooter>
        </>
      );
    case 'unsure':
      return (
        <>
          {heading(UNSURE, LOOK_FIRST)}
          <DialogFooter>
            <Button onClick={onClose}>Look in the list</Button>
          </DialogFooter>
        </>
      );
    case 'done':
      return (
        <>
          {heading(
            `${numberName(step.saved, numbers)} is connected`,
            number && number.id !== step.saved.id
              ? `You chose another phone, ${formatPhone(step.saved.displayPhone)}, so it was added as a new number. ${numberName(number, numbers)} is still not connected.`
              : isUnproven
                ? 'It stays marked red until a message arrives. Send a test message to be sure.'
                : 'New messages arrive here and on your phone from now on.',
          )}
          <ImportPanel id={step.saved.id} />
          <p className="soft text-pretty text-[13px]">
            WhatsApp unlinked your other devices, such as WhatsApp Web. You can link them again on your phone.
            {!number && ' Until you choose who can use this number, only owners and admins see its chats.'}
          </p>
          <DialogFooter>
            <Button onClick={onClose}>Done</Button>
          </DialogFooter>
        </>
      );
  }
}

const Working = ({ children }: { children: React.ReactNode }): JSX.Element => (
  <div className="flex gap-3 text-sm" role="status">
    <Loader2 className="mt-0.5 h-4 w-4 flex-none animate-spin text-[var(--soft)]" aria-hidden="true" />
    <div className="space-y-2">{children}</div>
  </div>
);

/** Buttons that stay in view under a long text, with a sign that there is more to read above them. */
function StickyFooter({ children }: { children: React.ReactNode }): JSX.Element {
  const end = useRef<HTMLDivElement>(null);
  const footer = useRef<HTMLDivElement>(null);
  const [hasMore, setHasMore] = useState(false);
  useEffect(() => {
    if (!end.current || !footer.current) return;
    const observer = new IntersectionObserver(([entry]) => setHasMore(!entry!.isIntersecting), {
      root: end.current.closest('[role="dialog"]'),
      rootMargin: `0px 0px -${footer.current.offsetHeight}px 0px`,
    });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, []);

  function scrollOn(): void {
    const dialog = end.current?.closest('[role="dialog"]');
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    dialog?.scrollBy({ top: dialog.clientHeight * 0.6, behavior });
  }
  return (
    <>
      <div ref={end} className="-mt-4 h-px" aria-hidden="true" />
      {/* Sticky stops at the padding of the dialog, so it needs the same 5 to reach the edge. */}
      <div ref={footer} className="sticky -bottom-5 z-10 -mx-5 -mb-5 -mt-1 rounded-b-2xl bg-background">
        {hasMore && (
          // Only for the eye and the mouse: with the keyboard or a screen reader the text is already in reach.
          <div
            className="pointer-events-none absolute inset-x-0 bottom-full flex h-14 items-end justify-center bg-gradient-to-t from-background to-transparent pb-1.5"
            aria-hidden="true"
          >
            <Button
              variant="outline"
              tabIndex={-1}
              className="pointer-events-auto relative !h-7 !px-3 text-xs after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
              onClick={scrollOn}
            >
              More to read <ChevronDown />
            </Button>
          </div>
        )}
        <DialogFooter className="flex-row justify-end border-t px-5 py-3.5">{children}</DialogFooter>
      </div>
    </>
  );
}

/** The number's import, as it goes on. */
function ImportPanel({ id }: { id: string }): JSX.Element | null {
  const phoneApp = useNumbers().data?.find((n) => n.id === id)?.phoneApp;
  return phoneApp ? <ImportDetails phoneApp={phoneApp} /> : null;
}

export function ImportDetails({ phoneApp }: { phoneApp: PhoneApp }): JSX.Element {
  const { text, announce, hint, busy, problem } = importStatus(phoneApp);
  const names = namesText(phoneApp);
  const Icon = busy ? Loader2 : problem ? TriangleAlert : phoneApp.historyState === 'DONE' ? Check : Info;
  return (
    <div className="space-y-2.5 rounded-xl bg-[var(--fill)] p-3.5 text-[13px]">
      <div className="flex gap-2.5">
        <Icon
          className={cn(
            'mt-0.5 h-4 w-4 flex-none',
            busy && 'animate-spin',
            problem ? 'text-[var(--bad)]' : 'soft',
          )}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="digits font-semibold">{text}</p>
          {phoneApp.historyState === 'RUNNING' && <ProgressBar value={phoneApp.progress} />}
          {hint && <p className="soft text-pretty">{hint}</p>}
          {phoneApp.skippedMessages > 0 && (
            <p className="soft text-pretty">
              Some messages were left out, mostly because WhatsApp hides those customers’ phone numbers.
            </p>
          )}
        </div>
      </div>
      {names && (
        <div className="flex gap-2.5">
          <Check className="soft mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
          <p className="digits">{names}</p>
        </div>
      )}
      <p className="sr-only" role="status">
        {announce}
      </p>
    </div>
  );
}

export function ImportDetailsDialog({
  number,
  phoneApp,
  onClose,
}: {
  number: WhatsAppNumber;
  phoneApp: PhoneApp;
  onClose: () => void;
}): JSX.Element {
  const name = useNumberName(number);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Older chats and names</DialogTitle>
          <DialogDescription>
            What WhatsApp copied from the phone with {name} when it was connected.
          </DialogDescription>
        </DialogHeader>
        <ImportDetails phoneApp={phoneApp} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export const ProgressBar = ({ value }: { value: number }): JSX.Element => (
  <div
    className="!my-2 h-1 max-w-xs overflow-hidden rounded-full bg-[var(--fill-strong)]"
    role="progressbar"
    aria-label="Adding older chats"
    aria-valuenow={value}
    aria-valuemin={0}
    aria-valuemax={100}
  >
    <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${value}%` }} />
  </div>
);

/** What people must know before they connect. The most important for a shop comes first. */
function Facts(): JSX.Element {
  return (
    <div className="space-y-4 text-[13px]">
      <Fact icon={Smartphone} title="Your phone keeps working">
        <li>Open the app at least every two weeks, or WhatsApp ends the connection</li>
        <li>WhatsApp unlinks your other devices. You can link them again, except WhatsApp for Windows</li>
        <li>
          Broadcast lists become read-only. Disappearing messages, view once and live location stop in
          one-to-one chats
        </li>
      </Fact>
      <Fact icon={CreditCard} title="What it may cost">
        <li>Messages from your phone stay free</li>
        <li>
          The first 1,000 replies a month from {APP_NAME} are free for each number. After that Meta charges
          you. Add a payment method at Meta, or later replies are not delivered
        </li>
      </Fact>
      <Fact icon={MessageCircle} title="When you can reply here">
        <li>
          For 24 hours after a customer writes. If they last wrote before you connected, answer on your phone
          until they write again
        </li>
      </Fact>
      <Fact icon={Users} title={`What ${APP_NAME} gets`}>
        <li>
          Names from your phone’s contact list, only for people you have chats with here. WhatsApp sends us the
          whole list. We delete the other names about an hour after the import ends, and at most 48 hours after
          you connect
        </li>
        <li>New messages, from here and from your phone</li>
        <li>
          If you agree in Meta’s window: older one-to-one chats of up to 6 months, with photos and files from
          the last 14 days
        </li>
        <li>Not included: groups, calls and status</li>
      </Fact>
      <p className="soft text-pretty">
        You need WhatsApp Business 2.24.17 or newer. The personal WhatsApp app does not work.
      </p>
    </div>
  );
}

function Fact({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <section className="flex gap-3">
      <Icon className="soft mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold">{title}</h3>
        <ul className="mt-1 list-disc space-y-1 pl-4 marker:text-[var(--soft)]">{children}</ul>
      </div>
    </section>
  );
}
