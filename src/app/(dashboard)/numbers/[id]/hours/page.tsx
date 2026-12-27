'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { PageBody } from '@/components/dashboard/section';
import { Topbar } from '@/components/dashboard/topbar';
import { isManager } from '@/components/inbox/conversation-menu';
import { CustomerPreview } from '@/components/numbers/customer-preview';
import { HoursForm } from '@/components/numbers/hours-form';
import { HoursWords } from '@/components/numbers/hours-words';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { NumberName, SimMark } from '@/components/ui/number-mark';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage, apiErrorStatus, loadProblem } from '@/lib/api/errors';
import { listOf, plural } from '@/lib/format';
import { useAutoMessagesOn } from '@/lib/hooks/use-auto-messages';
import { useFocusWhenLost } from '@/lib/hooks/use-focus-when-lost';
import { useNumberName, useNumbers } from '@/lib/hooks/use-inbox-data';
import { useLeaveGuard } from '@/lib/hooks/use-leave-guard';
import { numberName } from '@/lib/number-name';
import { useAuthStore } from '@/lib/stores/auth.store';
import { formatPhone } from '@/lib/utils';
import { changesBetween, isSame, newHours, problemsOf } from '@/lib/working-hours';
import type { NumberHours, WhatsAppNumber } from '@/types/api';

interface Draft {
  hours: NumberHours;
  /** What was saved when the changes began. */
  base: NumberHours;
}
/** Changes that were not saved, until the page is reloaded: the back button must not lose them. */
let kept: { owner: string; draft: Draft } | null = null;

export default function HoursPage(): JSX.Element {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const numbers = useNumbers();
  const canSend = useAutoMessagesOn();
  const number = numbers.data?.find((n) => n.id === id);
  // Taken away, deleted, or an older server without hours.
  const isGone = !!numbers.data && number?.hours === undefined;
  useEffect(() => {
    if (isGone) router.replace('/numbers');
  }, [isGone, router]);

  if (number?.hours !== undefined && canSend !== undefined) {
    return <Hours key={id} number={number} all={numbers.data!} canSend={canSend} />;
  }
  return (
    <>
      <Topbar title="Hours and messages" back={{ href: '/numbers', label: 'Back to Numbers' }} />
      <PageBody>
        {numbers.isError && !numbers.data ? (
          <div className="nothing" role="alert">
            <b>The working hours did not load</b>
            {loadProblem(numbers.error)}
            <button type="button" className="pill" onClick={() => void numbers.refetch()}>
              Try again
            </button>
          </div>
        ) : (
          <div role="status" aria-label="Loading" className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        )}
      </PageBody>
    </>
  );
}

interface Props {
  number: WhatsAppNumber;
  all: WhatsAppNumber[];
  /** Whether we send welcome and away messages at all. */
  canSend: boolean;
}

function Hours({ number: n, all, canSend }: Props): JSX.Element {
  const qc = useQueryClient();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const canManage = isManager(user);
  const name = useNumberName(n);
  const owner = `${user?.id} ${n.id}`;
  const workspace = user?.organizationName ?? '';
  const saved = n.hours ?? newHours(workspace);
  // For other numbers the phone does it, or nobody.
  const sends = canSend && n.provider !== 'UNOFFICIAL' && !n.phoneApp;

  const title = useRef<HTMLHeadingElement>(null);
  const focusIfLost = useFocusWhenLost(() => title.current?.focus());
  const [draft, setDraft] = useState(() => (canManage && kept?.owner === owner ? kept.draft : null));
  useEffect(() => {
    if (draft) kept = { owner, draft };
    else if (kept?.owner === owner) kept = null;
  }, [draft, owner]);
  const isDirty = !!draft && !isSame(draft.hours, saved);
  // Somebody else saved in between. Both can be looked at, and nobody's work goes without a word.
  const theirs = isDirty && draft.base.version !== saved.version ? changesBetween(draft.base, saved) : [];
  const isOutdated = theirs.length > 0;
  const [seesTheirs, setSeesTheirs] = useState(false);
  const showsTheirs = isOutdated && seesTheirs;
  const hours = showsTheirs ? saved : (draft?.hours ?? saved);
  const lost = isOutdated && draft ? changesBetween(draft.hours, saved).filter((part) => theirs.includes(part)) : [];
  const [isReplacing, setReplacing] = useState(false);
  // Theirs is read from its beginning, and mine goes on where it was.
  const place = useRef(0);
  const lookAt = (which: 'theirs' | 'mine'): void => {
    const page = document.querySelector('.page-body');
    const top = which === 'theirs' ? 0 : place.current;
    if (which === 'theirs') place.current = page?.scrollTop ?? 0;
    setSeesTheirs(which === 'theirs');
    setTimeout(() => page?.scrollTo(0, top), 0);
  };
  const [preview, setPreview] = useState<'welcome' | 'away'>('welcome');
  const change = (more: (old: NumberHours) => Partial<NumberHours>): void =>
    setDraft((old) => {
      const { hours: from, base } = old ?? { hours: saved, base: saved };
      return { base, hours: { ...from, ...more(from) } };
    });

  // What is missing is said once somebody wants to save, not while they are still writing.
  const [tried, setTried] = useState(false);
  const problems = tried && !showsTheirs ? problemsOf(hours, sends) : {};
  const count = Object.keys(problems).length;
  const toProblem = (): void =>
    // After the errors are drawn.
    void setTimeout(() => document.querySelector<HTMLElement>('main [aria-invalid="true"]')?.focus(), 0);

  const save = useMutation({
    mutationFn: (sent: NumberHours) => numbersApi.saveHours(n.id, { ...sent, version: saved.version }),
    onSuccess: (_, sent) => {
      const version = saved.version + 1;
      qc.setQueryData<WhatsAppNumber[]>(['whatsapp-numbers'], (old) =>
        old?.map((o) => (o.id === n.id ? { ...o, hours: { ...sent, version } } : o)),
      );
      // Somebody can go on writing while it is saved.
      setDraft((now) => (!now || now.hours === sent ? null : { hours: now.hours, base: { ...sent, version } }));
      setTried(false);
      setSeesTheirs(false);
      const isOn = (h: NumberHours): string => `${h.welcome.isOn} ${h.isOn && h.away.isOn}`;
      const [welcome, away] = [sent.welcome.isOn, sent.isOn && sent.away.isOn].map((on) => (on ? 'on' : 'off'));
      toast.success(
        sends && isOn(sent) !== isOn(saved)
          ? `Saved. ${name}: welcome message ${welcome}, away message ${away}`
          : `Saved for ${name}`,
      );
      focusIfLost();
    },
    onError: (err) => {
      // The newer hours come, and the bar below says what to do.
      if (apiErrorStatus(err) !== 409) toast.error(apiErrorMessage(err, 'This was not saved. Your changes are still here. Try again.'));
    },
    onSettled: () => {
      setReplacing(false);
      return qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
    },
  });
  const trySaving = (): void => {
    if (Object.keys(problemsOf(hours, sends)).length > 0) {
      setTried(true);
      toProblem();
    } else if (lost.length > 0) setReplacing(true);
    else save.mutate(hours);
  };
  const discard = (): void => {
    setDraft(null);
    setTried(false);
    setSeesTheirs(false);
    focusIfLost();
  };

  const [leaveTo, setLeaveTo] = useLeaveGuard(isDirty);
  const goTo = (href: string): void => (isDirty ? setLeaveTo(href) : router.push(href));
  const others = all.filter((o) => o.id !== n.id && o.hours !== undefined);

  return (
    <>
      <Topbar title="Hours and messages" titleRef={title} back={{ href: '/numbers', label: 'Back to Numbers' }} />
      <PageBody wide={sends}>
        <div className="hours">
          <div className="hours-grid" data-alone={sends ? undefined : ''}>
            <div className="hours-main">
              <div className="hours-head" data-color={n.color}>
                <SimMark detailed className="!h-6 !w-5 text-[var(--n)]" />
                <div className="min-w-0 flex-1">
                  <h2 className="text-[17px] font-bold leading-tight">
                    <NumberName number={n} phoneShown="always" />
                  </h2>
                  <span className="soft digits text-xs">{formatPhone(n.displayPhone)}</span>
                </div>
                {others.length > 0 && (
                  <Select aria-label="Go to another number" value="" onChange={(e) => goTo(`/numbers/${e.target.value}/hours`)}>
                    <option value="" disabled hidden>
                      Other numbers
                    </option>
                    {others.map((o) => (
                      <option key={o.id} value={o.id}>
                        {numberName(o, all)}
                      </option>
                    ))}
                  </Select>
                )}
              </div>
              {canManage && !showsTheirs ? (
                <HoursForm
                  number={n}
                  hours={hours}
                  all={all}
                  canSend={canSend}
                  sends={sends}
                  problems={problems}
                  onChange={change}
                  onMessage={setPreview}
                />
              ) : (
                <HoursWords number={n} hours={hours} canSend={canSend} sends={sends} isTheirs={showsTheirs} />
              )}
            </div>
            {sends && (
              <aside className="hours-side" aria-labelledby="preview-title">
                <CustomerPreview number={n} hours={hours} business={workspace} shown={preview} onShow={setPreview} />
              </aside>
            )}
          </div>
        </div>
      </PageBody>

      {isDirty && (
        <div className="save-bar" role="region" aria-label="Unsaved changes">
          <span className="min-w-0 flex-1 text-pretty" role="status">
            {showsTheirs ? (
              <>
                <b className="font-semibold">This is theirs.</b> They changed {listOf(theirs, 'and')}. “Keep theirs” deletes your changes.
              </>
            ) : isOutdated ? (
              <>
                <b className="font-semibold">Somebody else has changed {listOf(theirs, 'and')} meanwhile.</b> Your changes are not saved.
              </>
            ) : count > 0 ? (
              <button type="button" className="font-medium text-destructive underline underline-offset-2" onClick={toProblem}>
                {plural(count, 'thing')} to fix
              </button>
            ) : (
              <>Not saved.{sends && ' Customers get nothing new until you save.'}</>
            )}
          </span>
          <Button variant="outline" onClick={isOutdated ? () => lookAt(showsTheirs ? 'mine' : 'theirs') : discard}>
            {showsTheirs ? 'Back to mine' : isOutdated ? 'Show theirs' : 'Discard'}
          </Button>
          <Button busy={save.isPending} onClick={showsTheirs ? discard : trySaving}>
            {showsTheirs ? 'Keep theirs' : isOutdated ? 'Save mine instead' : 'Save'}
          </Button>
        </div>
      )}
      {isReplacing && isOutdated && (
        <ConfirmDialog
          title="Save yours instead?"
          description={`Yours replaces what somebody else has changed meanwhile: ${listOf(lost, 'and')}.`}
          action="Save mine instead"
          pending={save.isPending}
          onConfirm={() => save.mutate(hours)}
          onClose={() => setReplacing(false)}
        />
      )}
      {leaveTo && (
        <ConfirmDialog
          title="Leave without saving?"
          description={sends ? 'Your changes to the hours and messages are lost.' : 'Your changes to the hours are lost.'}
          action="Leave without saving"
          cancel="Keep editing"
          pending={false}
          onConfirm={() => {
            setDraft(null);
            setLeaveTo(null);
            router.push(leaveTo);
          }}
          onClose={() => setLeaveTo(null)}
        />
      )}
    </>
  );
}
