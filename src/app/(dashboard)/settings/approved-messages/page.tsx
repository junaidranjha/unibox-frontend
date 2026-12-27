'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ApprovedMaker, KEPT_TOAST, keptMessage, type MakerStart } from '@/components/approved/approved-maker';
import { ApprovedRow } from '@/components/approved/approved-row';
import { CheckAgainDialog } from '@/components/approved/check-again-dialog';
import { OutsideLink } from '@/components/approved/outside-link';
import { PageBody } from '@/components/dashboard/section';
import { Topbar } from '@/components/dashboard/topbar';
import { isManager } from '@/components/inbox/conversation-menu';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { NumberTag } from '@/components/ui/number-mark';
import { Skeleton } from '@/components/ui/skeleton';
import { approvedApi } from '@/lib/api/endpoints';
import { apiErrorMessage, loadProblem } from '@/lib/api/errors';
import { byUrgency, comingDay, dateWords, limitWords, MEET, namesOf, PRICES, rowOf, sayOf, warningWords } from '@/lib/approved';
import { APP_NAME } from '@/lib/brand';
import { useApproved, useApprovedOn, usePutApproved } from '@/lib/hooks/use-approved';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useNow } from '@/lib/hooks/use-now';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { ApprovedMessage, ApprovedMessages, WhatsAppNumber } from '@/types/api';

const EMPTY: MakerStart = { wabaId: null, name: '', text: '', language: 'en', examples: {}, purpose: null };

export default function ApprovedMessagesPage(): JSX.Element | null {
  const user = useAuthStore((s) => s.user);
  const isOn = useApprovedOn();
  const router = useRouter();
  const approved = useApproved(!!isOn);
  const numbers = useNumbers();
  const title = useRef<HTMLHeadingElement>(null);
  const [making, setMaking] = useState<MakerStart | null>(null);
  const canManage = isManager(user);
  const owner = `${user?.organizationId} ${user?.id}`;

  useEffect(() => {
    if (isOn === false) router.replace('/settings');
  }, [isOn, router]);
  if (isOn === false) return null;

  const { data } = approved;
  const accounts = data?.accounts ?? [];
  function makeNew(): void {
    const only = accounts.length === 1 ? accounts[0].wabaId : null;
    const form = keptMessage(owner) ?? EMPTY;
    // Its numbers may have been removed since.
    const isKnown = accounts.some((a) => a.wabaId === form.wabaId);
    toast.dismiss(KEPT_TOAST);
    setMaking({ ...form, wabaId: isKnown ? form.wabaId : only });
  }

  return (
    <>
      <Topbar title="Approved messages" titleRef={title} back={{ href: '/settings', label: 'Back to Settings' }}>
        {canManage && accounts.length > 0 && (
          <Button aria-label="New approved message" onClick={makeNew}>
            <Plus /> <span>New<span className="phone-hidden"> message</span></span>
          </Button>
        )}
      </Topbar>
      <PageBody>
        {!data || !numbers.data ? (
          <Loading error={approved.error ?? numbers.error} retry={() => void Promise.all([approved.refetch(), numbers.refetch()])} />
        ) : canManage ? (
          <Everything
            data={data}
            numbers={numbers.data}
            onMake={setMaking}
            toTitle={() => title.current}
          />
        ) : (
          <div className="nothing">
            <b>Only owners and admins can change these</b>
            You can use them from the reply box. Nothing fits? Ask {namesOf(data.managers)} for a new one.
          </div>
        )}
      </PageBody>
      {making && (
        <ApprovedMaker
          start={making}
          owner={owner}
          accounts={accounts}
          numbers={numbers.data ?? []}
          onClose={() => setMaking(null)}
          toTitle={() => title.current}
        />
      )}
    </>
  );
}

function Loading({ error, retry }: { error: Error | null; retry: () => void }): JSX.Element {
  if (error) {
    return (
      <div className="nothing" role="alert">
        <b>Approved messages did not load</b>
        {loadProblem(error)}
        <button type="button" className="pill" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }
  return (
    <div role="status" aria-label="Loading" className="space-y-3">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function Warning({ warning, now }: { warning: NonNullable<ApprovedMessages['accounts'][number]['warning']>; now: number }): JSX.Element {
  const { title, text } = warningWords(warning, now);
  return (
    <div className="maker-note !mb-2.5" data-bad role="status">
      <b>{title}</b>
      {text}
    </div>
  );
}

function Everything({
  data,
  numbers,
  onMake,
  toTitle,
}: {
  data: ApprovedMessages;
  numbers: WhatsAppNumber[];
  onMake: (start: MakerStart) => void;
  toTitle: () => HTMLElement | null;
}): JSX.Element {
  const now = useNow();
  const qc = useQueryClient();
  const put = usePutApproved();
  const [asking, setAsking] = useState<{ kind: 'check' | 'delete'; message: ApprovedMessage } | null>(null);
  const later = numbers.filter((n) => n.provider === 'THREESIXTYDIALOG');

  const save = useMutation({
    mutationFn: ({ act, id }: { act: 'allow' | 'stop' | 'opened'; id: string }) => approvedApi[act](id),
    onSuccess: (saved, { act }) => {
      put(saved.id, saved);
      if (act !== 'opened') say(saved, act);
    },
    onError: (err, { act }) => {
      void qc.invalidateQueries({ queryKey: ['approved-messages'] }); // it may be another than what is shown
      if (act !== 'opened') toast.error(apiErrorMessage(err, 'That was not saved. Try again.'));
    },
  });

  /** Say what changed, with a way back. */
  function say(m: ApprovedMessage, act: 'allow' | 'stop'): void {
    const day = comingDay(m.changesAt, now);
    const text =
      act === 'allow'
        ? m.isAdvertising ? `Your team can use “${m.name}” now` : `Your team can go on using “${m.name}”`
        : m.isAdvertising
          ? `Your team can’t use “${m.name}” any more`
          : `${day ? `From ${day}` : 'When it is advertising,'} your team can’t use “${m.name}”`;
    sayOf(m.id, text, { undo: () => save.mutate({ act: act === 'allow' ? 'stop' : 'allow', id: m.id }) });
  }

  const remove = useMutation({
    mutationFn: (m: ApprovedMessage) => approvedApi.remove(m.id),
    onSuccess: (_, m) => {
      setAsking(null);
      put(m.id, null);
      sayOf(m.id, `Deleted “${m.name}”`);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'It may not have been deleted. Look again in a minute.')),
  });

  const startWith = (m: ApprovedMessage, wabaId: string): MakerStart => ({
    wabaId, name: m.name, text: m.text, language: m.language, examples: m.examples, purpose: m.purpose,
  });
  const copyOf = (m: ApprovedMessage, wabaId: string): MakerStart => ({
    ...startWith(m, wabaId),
    name: `${m.name.slice(0, 73)} ${['off', 'gone', 'archived'].includes(m.state) ? '(new)' : '(copy)'}`,
  });

  return (
    <>
      <div className="soft space-y-2 text-pretty text-[13px]">
        <p>{MEET} You also need one to write first.</p>
        <p>
          Meta charges for each one. They are not part of the 1,000 free replies. Your company pays this to Meta, WhatsApp’s
          owner.{' '}
          <span className="text-foreground">
            <OutsideLink href={PRICES}>Meta’s prices</OutsideLink>
          </span>
        </p>
      </div>

      {data.accounts.map(({ wabaId, messages, unknownSince, warning, limit }) => (
        <section key={wabaId}>
          <h2 className="sr-only">Messages for these numbers</h2>
          <div className="number-tags mb-2.5">
            {numbers.filter((n) => n.wabaId === wabaId).map((n) => <NumberTag key={n.id} number={n} />)}
          </div>
          {unknownSince && (
            <p className="mb-2.5 text-pretty text-[13px]" role="status">
              <b className="font-semibold">We have not been able to ask WhatsApp since {dateWords(unknownSince, now)}.</b> What
              you see here may be out of date. Open{' '}
              <Link href="/numbers" className="font-medium underline underline-offset-2">
                Numbers
              </Link>{' '}
              to see if these numbers are connected.
            </p>
          )}
          {warning && <Warning warning={warning} now={now} />}
          {messages.length === 0 ? (
            <div className="nothing !py-6">
              <b>No approved messages yet</b>
              WhatsApp reads each one before you can use it.
            </div>
          ) : (
            <ul className="overflow-hidden rounded-xl border">
              {[...messages].sort(byUrgency).map((m) => (
                <ApprovedRow
                  key={m.id}
                  message={m}
                  now={now}
                  busy={save.isPending && save.variables.id === m.id}
                  isAlone={data.managers.length === 1}
                  edit={() => onMake({ ...startWith(m, wabaId), editing: m })}
                  copy={() => onMake(copyOf(m, wabaId))}
                  allow={() => {
                    rowOf(m.id)?.focus(); // the button is about to go
                    save.mutate({ act: 'allow', id: m.id });
                  }}
                  stop={() => {
                    rowOf(m.id)?.focus();
                    save.mutate({ act: 'stop', id: m.id });
                  }}
                  checkAgain={() => setAsking({ kind: 'check', message: m })}
                  remove={() => setAsking({ kind: 'delete', message: m })}
                />
              ))}
            </ul>
          )}
          {limit && <p className="soft mt-2 text-pretty text-xs">{limitWords(limit)}</p>}
        </section>
      ))}

      {data.accounts.length === 0 && later.length === 0 && (
        <div className="nothing">
          <b>No number for approved messages yet</b>
          They work with numbers that are connected through Meta. Numbers linked with a QR code need none.
        </div>
      )}
      {later.length > 0 && (
        <section>
          <div className="number-tags">
            {later.map((n) => <NumberTag key={n.id} number={n} />)}
          </div>
          <p className="soft mt-1.5 text-pretty text-[13px]">
            Approved messages come later for {later.length === 1 ? 'this number, because it is' : 'these numbers, because they are'}{' '}
            connected through 360dialog.
          </p>
        </section>
      )}
      {data.accounts.length > 0 && (
        <p className="soft -mt-4 text-pretty text-xs">
          Messages made in Meta’s WhatsApp Manager or in another program are not shown here. They keep working there.
        </p>
      )}

      {asking?.kind === 'check' && (
        <CheckAgainDialog
          message={asking.message}
          now={now}
          onOpened={() => {
            save.mutate({ act: 'opened', id: asking.message.id });
            setAsking(null);
          }}
          onClose={() => setAsking(null)}
          returnFocus={(opener) => opener ?? rowOf(asking.message.id) ?? toTitle()}
        />
      )}
      {asking?.kind === 'delete' && (
        <ConfirmDialog
          title={`Delete “${asking.message.name}”?`}
          description={deleteWords(asking.message)}
          action="Delete message"
          pending={remove.isPending}
          returnFocus={(opener) => opener ?? rowOf(asking.message.id) ?? toTitle()}
          onConfirm={() => remove.mutate(asking.message)}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

const deleteWords = ({ state }: ApprovedMessage): string =>
  state === 'draft'
    ? `It was never sent to WhatsApp. ${APP_NAME} does not prepare it again.`
    : 'Your team can no longer send it. Messages already sent stay in their chats. To use it again, WhatsApp has to approve it again.';
