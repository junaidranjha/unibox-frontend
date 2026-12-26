'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Section, SectionRow } from '@/components/dashboard/section';
import { isManager } from '@/components/inbox/conversation-menu';
import { ConfirmAddress } from '@/components/settings/confirm-address';
import { QuietDays } from '@/components/settings/quiet-days';
import { Button } from '@/components/ui/button';
import { NumberName, SimMark } from '@/components/ui/number-mark';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { alertText, DAYS, waitText } from '@/lib/alerts';
import { loadProblem } from '@/lib/api/errors';
import { APP_NAME } from '@/lib/brand';
import { alertOf, useAlertEmailsOn, useAlerts, useMe, useSaveAlerts } from '@/lib/hooks/use-alerts';
import { useNumberName, useNumbers } from '@/lib/hooks/use-inbox-data';
import { useIsAlone } from '@/lib/hooks/use-number-problems';
import { useAuthStore } from '@/lib/stores/auth.store';
import { offerUndo } from '@/lib/undo';
import { formatPhone } from '@/lib/utils';
import type { NumberAlert, WhatsAppNumber } from '@/types/api';

const ID = 'alerts';

/** How this person is told about customers who wait, for each number. Only while we send emails at all. */
export function AlertSettings(): JSX.Element | null {
  const isOn = useAlertEmailsOn();
  const manages = isManager(useAuthStore((s) => s.user));
  const isAlone = useIsAlone();
  const me = useMe(isOn);
  const alerts = useAlerts(isOn);
  const numbers = useNumbers();
  const { saveNumbers, changeNumber, saveEmailAfter } = useSaveAlerts();
  const [openId, setOpenId] = useState<string | null>(null);

  const isLoaded = !!me.data && !!alerts.data && !!numbers.data;
  const failed = [me, alerts, numbers].filter((q) => q.isError && !q.data);
  // From the link in an email. The browser looked for this part before it was there.
  const wasShown = useRef(false);
  useEffect(() => {
    if (!isLoaded || wasShown.current) return;
    wasShown.current = true;
    if (window.location.hash === `#${ID}`) document.getElementById(ID)?.scrollIntoView();
  }, [isLoaded]);

  if (!isOn) return null;
  const all = numbers.data ?? [];
  const applyToAll = (alert: NumberAlert, name: string): void => {
    const before = all.map((n) => alertOf(alerts.data, n.id));
    saveNumbers(all.map((n) => ({ ...alert, whatsappNumberId: n.id })));
    offerUndo(ID, `${all.length === 2 ? 'Both' : `All ${all.length}`} numbers now alert you like ${name}`, () => saveNumbers(before));
  };
  const isTold = all.some((n) => n.isActive && alertOf(alerts.data, n.id).email);
  const told = [
    ...(!isTold ? [] : isAlone ? ['customers who wait for an answer'] : ['your chats', 'chats nobody has taken']),
    ...(manages ? ['a number that stops working, always by email'] : []),
  ];

  return (
    <Section
      id={ID}
      title="Alerts"
      description="When customers wait and you are away, an email tells you. These settings are only yours."
      footnote={
        isLoaded &&
        (told.length === 0 ? (
          'You get no alerts.'
        ) : (
          <>
            {me.data.emailConfirmedAt ? 'You get alerts for:' : 'Once you have confirmed your address, you get alerts for:'}
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {told.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </>
        ))
      }
    >
      {failed.length > 0 ? (
        <SectionRow role="alert">
          <span className="flex-1">Your alerts did not load. {loadProblem(failed[0].error)}</span>
          <Button variant="outline" onClick={() => failed.forEach((q) => void q.refetch())}>
            Try again
          </Button>
        </SectionRow>
      ) : (
        !isLoaded &&
        [0, 1, 2].map((i) => (
          <SectionRow key={i}>
            <Skeleton className="h-6 w-full" />
          </SectionRow>
        ))
      )}
      {isLoaded && (
        <>
          {!me.data.emailConfirmedAt && <ConfirmAddress me={me.data} />}
          {all.length === 0 && (
            <SectionRow className="soft">
              {manages
                ? 'You have no numbers yet. Connect one, then choose its alerts here.'
                : 'You have no numbers yet. Once an admin gives you one, you choose its alerts here.'}
            </SectionRow>
          )}
          {all.map((n) => (
            <AlertRow
              key={n.id}
              number={n}
              alert={alertOf(alerts.data, n.id)}
              email={me.data.email}
              emailAfter={alerts.data.emailAfter}
              manages={manages}
              isOpen={openId === n.id}
              onToggle={() => setOpenId(openId === n.id ? null : n.id)}
              onChange={(change) => changeNumber(n.id, (old) => ({ ...old, ...change(old) }))}
              onUseForAll={all.length > 1 ? applyToAll : undefined}
            />
          ))}
          {all.length > 0 && (
            <SectionRow className="max-[760px]:flex-wrap">
              <label className="min-w-0 flex-1 text-pretty max-[760px]:basis-full" htmlFor="email-after">
                Email me after
                <span className="soft block">
                  When a customer has waited this long and you have not used {APP_NAME} in that time, on any device. One
                  email for all numbers, then no more until you are back.
                </span>
              </label>
              <Select id="email-after" value={alerts.data.emailAfter} onChange={(e) => saveEmailAfter(Number(e.target.value))}>
                {[15, 30, 60].map((m) => (
                  <option key={m} value={m}>
                    {waitText(m)}
                  </option>
                ))}
              </Select>
            </SectionRow>
          )}
        </>
      )}
    </Section>
  );
}

function AlertRow({
  number: n,
  alert,
  email,
  emailAfter,
  manages,
  isOpen,
  onToggle,
  onChange,
  onUseForAll,
}: {
  number: WhatsAppNumber;
  alert: NumberAlert;
  email: string;
  emailAfter: number;
  manages: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onChange: (change: (old: NumberAlert) => Partial<NumberAlert>) => void;
  onUseForAll?: (alert: NumberAlert, name: string) => void;
}): JSX.Element {
  const name = useNumberName(n);
  const body = `alerts-${n.id}`;
  return (
    <li className="alert-item" data-color={n.color}>
      <button type="button" className="alert-head" aria-expanded={isOpen} aria-controls={body} onClick={onToggle}>
        <SimMark detailed className="!h-6 !w-5" />
        <span className="alert-name">
          <span className="block font-semibold">
            <NumberName number={n} phoneShown="always" />
          </span>
          <span className="soft digits block text-xs">{formatPhone(n.displayPhone)}</span>
        </span>
        <span className="soft alert-sum">{alertText(alert, n.isActive)}</span>
        <ChevronDown className="soft turn h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {isOpen && (
        <div className="alert-body" id={body}>
          <div className="setting">
            <div className="min-w-0 flex-1">
              Email
              <span className="soft block [overflow-wrap:anywhere]">
                When a customer has waited {waitText(emailAfter)} and you have not been here. To {email}.
              </span>
            </div>
            <Switch on={alert.email} label={`Email for ${name}`} onChange={(email) => onChange(() => ({ email }))} />
          </div>
          {alert.email && (
            <div className="setting quiet">
              <div className="min-w-0 flex-1">
                <label htmlFor={`quiet-${n.id}`}>Quiet hours</label>
                <span className="soft block">
                  No alerts about customers. If you are still away when they end, one email tells you who waits.
                  {manages && ' If a number stops, you still get an email.'}
                </span>
              </div>
              <Select
                id={`quiet-${n.id}`}
                value={alert.quiet}
                onChange={(e) => {
                  const quiet = e.target.value as NumberAlert['quiet'];
                  onChange(() => ({ quiet }));
                }}
              >
                <option value="NEVER">Never</option>
                <option value="DAYS">On days I choose</option>
              </Select>
            </div>
          )}
          {alert.email && alert.quiet === 'DAYS' && (
            <QuietDays
              days={alert.quietDays}
              onChange={(change) => onChange((old) => ({ quietDays: change(old.quietDays) }))}
              onSame={(like) => {
                const { quietDays } = alert;
                onChange((old) => ({ quietDays: old.quietDays.map(({ day }) => ({ ...like, day })) }));
                offerUndo(ID, `All chosen days are like ${DAYS[like.day]}`, () => onChange(() => ({ quietDays })));
              }}
            />
          )}
          {onUseForAll && (
            <div className="setting">
              <Button variant="outline" onClick={() => onUseForAll(alert, name)}>
                Use these for all my numbers
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
