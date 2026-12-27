'use client';

import { AppWindow, BellOff, ChevronDown, Play, Volume2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Section, SectionRow } from '@/components/dashboard/section';
import { turnPopupsOn, turnSoundOn } from '@/components/inbox/alert-strip';
import { isManager } from '@/components/inbox/conversation-menu';
import { AllowPopupsDialog } from '@/components/settings/allow-popups-dialog';
import { ConfirmAddress } from '@/components/settings/confirm-address';
import { QuietDays } from '@/components/settings/quiet-days';
import { Button } from '@/components/ui/button';
import { NumberName, SimMark } from '@/components/ui/number-mark';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { alertText, DAYS, examplePopup, waitText } from '@/lib/alerts';
import { loadProblem } from '@/lib/api/errors';
import { APP_NAME } from '@/lib/brand';
import { alertOf, useAlertEmailsOn, useAlerts, useMe, useSaveAlerts } from '@/lib/hooks/use-alerts';
import { useNumberName, useNumbers } from '@/lib/hooks/use-inbox-data';
import { useFocusWhenLost } from '@/lib/hooks/use-focus-when-lost';
import { useIsAlone } from '@/lib/hooks/use-number-problems';
import { useMedia } from '@/lib/hooks/use-media';
import { numberName } from '@/lib/number-name';
import { showExample, type PopupWords } from '@/lib/live-alerts';
import { playSound } from '@/lib/sound';
import { useAlertStore, type PopupState } from '@/lib/stores/alert.store';
import { useAuthStore } from '@/lib/stores/auth.store';
import { TOUCH } from '@/lib/stores/ui.store';
import { offerUndo } from '@/lib/undo';
import { formatPhone } from '@/lib/utils';
import type { Me, NumberAlert, WhatsAppNumber } from '@/types/api';

const ID = 'alerts';

/** How this person is told about customers, for each number. Without emails, sound and pop-ups are left. */
export function AlertSettings(): JSX.Element {
  const emails = useAlertEmailsOn();
  const manages = isManager(useAuthStore((s) => s.user));
  const isAlone = useIsAlone();
  const me = useMe(emails);
  const alerts = useAlerts();
  const numbers = useNumbers();
  const { saveNumbers, changeNumber, save } = useSaveAlerts();
  const popups = useAlertStore((s) => s.popups);
  const isTouch = useMedia(TOUCH);
  const [openId, setOpenId] = useState<string | null>(null);

  const isLoaded = (!emails || !!me.data) && !!alerts.data && !!numbers.data;
  const failed = [...(emails ? [me] : []), alerts, numbers].filter((q) => q.isError && !q.data);
  // From the link in an email. The browser looked for this part before it was there.
  const wasShown = useRef(false);
  useEffect(() => {
    if (!isLoaded || wasShown.current) return;
    wasShown.current = true;
    if (window.location.hash === `#${ID}`) document.getElementById(ID)?.scrollIntoView();
  }, [isLoaded]);

  const all = numbers.data ?? [];
  const applyToAll = (alert: NumberAlert, name: string): void => {
    const before = all.map((n) => alertOf(alerts.data, n.id));
    saveNumbers(all.map((n) => ({ ...alert, whatsappNumberId: n.id })));
    const open = alert.quiet === 'CLOSED' ? all.filter((n) => !n.hours?.isOn) : [];
    const neverQuiet =
      open.length === 0 ? '' : `. ${open.length === 1 ? `${numberName(open[0], all)} has` : `${open.length} of them have`} no working hours, so ${open.length === 1 ? 'it is' : 'they are'} never quiet`;
    offerUndo(ID, `${all.length === 2 ? 'Both' : `All ${all.length}`} numbers now alert you like ${name}${neverQuiet}`, () => saveNumbers(before));
  };
  const active = all.filter((n) => n.isActive).map((n) => alertOf(alerts.data, n.id));
  const isLive = active.some((a) => a.sound || (a.popup && popups === 'granted'));
  const isMailed = emails && active.some((a) => a.email);
  const isConfirmed = !!me.data?.emailConfirmedAt;
  const stopsLater = 'by email once you have confirmed your address';
  const told = [
    ...(!isLive && !isMailed ? [] : isAlone ? ['every new message'] : ['your chats', 'chats nobody has taken']),
    ...(isLive && !isAlone ? ['notes that mention you'] : []),
    ...(isLive || isMailed
      ? [`reminders you set${isMailed && isConfirmed ? ', by email if you are away' : ''}. In quiet hours they wait until the end`]
      : []),
    ...(manages && emails ? [`a number that stops working, ${isLive && !isConfirmed ? stopsLater : 'always by email'}`] : []),
  ];

  const works = isTouch
    ? 'Sound plays only while this page is on the screen.'
    : `${popups === 'none' ? 'Sound works' : 'Sound and pop-ups work'} while ${APP_NAME} is open in a tab.`;
  const away = emails && isConfirmed ? (isTouch ? 'On a phone or tablet, email tells you. ' : ' When you are away, an email tells you.') : '';

  return (
    <Section
      id={ID}
      title="Alerts"
      description={`${isTouch ? away + works : works + away} These settings are only yours.`}
      footnote={
        isLoaded &&
        (told.length === 0 ? (
          'You get no alerts.'
        ) : (
          <>
            {isLive || isConfirmed ? 'You get alerts for:' : 'Once you have confirmed your address, you get alerts for:'}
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
          {emails && !me.data!.emailConfirmedAt && <ConfirmAddress me={me.data!} />}
          <SoundAndPopups example={examplePopup(alerts.data.popupText, all[0]?.displayName ?? 'Sales')} />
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
              email={emails ? me.data! : null}
              emailAfter={alerts.data.emailAfter}
              popups={popups}
              manages={manages}
              isOpen={openId === n.id}
              onToggle={() => setOpenId(openId === n.id ? null : n.id)}
              onChange={(change) => changeNumber(n.id, (old) => ({ ...old, ...change(old) }))}
              onUseForAll={all.length > 1 ? applyToAll : undefined}
            />
          ))}
          {emails && all.length > 0 && (
            <SectionRow className="max-[760px]:flex-wrap">
              <label className="min-w-0 flex-1 text-pretty max-[760px]:basis-full" htmlFor="email-after">
                Email me after
                <span className="soft block">
                  When a customer has waited this long and you have not used {APP_NAME} in that time, on any device. One
                  email for all numbers, then no more until you are back.
                </span>
              </label>
              <Select id="email-after" value={alerts.data.emailAfter} onChange={(e) => save({ emailAfter: Number(e.target.value) })}>
                {[15, 30, 60].map((m) => (
                  <option key={m} value={m}>
                    {waitText(m)}
                  </option>
                ))}
              </Select>
            </SectionRow>
          )}
          {popups !== 'none' && all.length > 0 && (
            <SectionRow>
              <span className="min-w-0 flex-1 text-pretty">
                Show names and messages in pop-ups
                <span className="soft block">
                  Turn this off if others can see your screen. The pop-up then only says which number.
                </span>
              </span>
              <Switch
                on={alerts.data.popupText}
                label="Show names and messages in pop-ups"
                onChange={(popupText) => save({ popupText })}
              />
            </SectionRow>
          )}
        </>
      )}
    </Section>
  );
}

/** What the browser allows. The same for all numbers. */
function SoundAndPopups({ example }: { example: PopupWords }): JSX.Element {
  const { popups, isAsking, isSilent } = useAlertStore();
  const [isHelpOpen, setHelpOpen] = useState(false);
  // What was pressed can be gone afterwards. The keyboard goes on from the row that stands there now.
  const focusIfLost = useFocusWhenLost(() =>
    document.querySelector<HTMLElement>(`#${ID} [data-popups] button, #${ID} .alert-head`)?.focus(),
  );
  const closeHelp = useCallback(() => {
    setHelpOpen(false);
    focusIfLost();
  }, [focusIfLost]);
  return (
    <>
      {isSilent && (
        <SectionRow className="max-[760px]:flex-wrap">
          <Volume2 className="soft h-4 w-4 flex-none" aria-hidden="true" />
          <span className="min-w-0 flex-1 basis-60 text-pretty" role="status">
            <b className="block font-semibold">Sound is off until you click</b>
            <span className="soft">Your browser wants one click or key on this page first, each time you open it.</span>
          </span>
          <Button variant="outline" onClick={() => void turnSoundOn().then(focusIfLost)}>
            Turn sound on
          </Button>
        </SectionRow>
      )}
      {popups === 'granted' && (
        <SectionRow data-popups="">
          <AppWindow className="soft h-4 w-4 flex-none" aria-hidden="true" />
          <span className="min-w-0 flex-1">Pop-ups are allowed in this browser</span>
          <Button variant="outline" onClick={() => showExample(example)}>
            Show me one
          </Button>
        </SectionRow>
      )}
      {popups === 'default' && (
        <SectionRow data-popups="" className="max-[760px]:flex-wrap">
          <AppWindow className="soft h-4 w-4 flex-none" aria-hidden="true" />
          <span className="min-w-0 flex-1 basis-60 text-pretty">
            <b className="block font-semibold">{isAsking ? 'Your browser is asking now' : 'Pop-ups are not on yet'}</b>
            <span className="soft">
              {isAsking ? 'Choose “Allow” in its window.' : 'Your browser asks you if it may show them.'}
            </span>
          </span>
          <Button variant="outline" disabled={isAsking} onClick={() => void turnPopupsOn().then(focusIfLost)}>
            Turn on pop-ups
          </Button>
        </SectionRow>
      )}
      {popups === 'denied' && (
        <SectionRow data-popups="" className="max-[760px]:flex-wrap">
          <BellOff className="soft h-4 w-4 flex-none" aria-hidden="true" />
          <span className="min-w-0 flex-1 basis-60 text-pretty">
            <b className="block font-semibold">This browser blocks our pop-ups</b>
            <span className="soft">
              Your other alerts still work. Only you can allow pop-ups again, in the browser itself.
            </span>
          </span>
          <Button variant="outline" onClick={() => setHelpOpen(true)}>
            Show me how
          </Button>
        </SectionRow>
      )}
      {isHelpOpen && <AllowPopupsDialog onClose={closeHelp} />}
    </>
  );
}

function afterQuiet({ popup, sound, email }: { popup: boolean; sound: boolean; email: boolean }): string {
  if (!popup && !sound) return !email ? '' : 'If you are still away when they end, one email tells you who waits.';
  const first = popup ? 'one alert says how many customers wait' : 'one sound tells you if customers wait';
  return `Afterwards, ${first}${email ? ', or one email if you are still away' : ''}.`;
}

const POPUP_TEXT: Record<PopupState, string> = {
  granted: `A small window from your browser, when you are in another tab or program. Not while you look at ${APP_NAME}.`,
  denied: 'Blocked by this browser. See “Show me how” above.',
  default: 'Works after your browser allows it. See above.',
  none: '',
};

function AlertRow({
  number: n,
  alert,
  email,
  emailAfter,
  popups,
  manages,
  isOpen,
  onToggle,
  onChange,
  onUseForAll,
}: {
  number: WhatsAppNumber;
  alert: NumberAlert;
  /** Null while we send no emails. */
  email: Me | null;
  emailAfter: number;
  popups: PopupState;
  manages: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onChange: (change: (old: NumberAlert) => Partial<NumberAlert>) => void;
  onUseForAll?: (alert: NumberAlert, name: string) => void;
}): JSX.Element {
  const name = useNumberName(n);
  const body = `alerts-${n.id}`;
  const canPopup = popups === 'granted';
  const isAnyOn = alert.sound || (alert.popup && popups !== 'none') || (alert.email && !!email);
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
        <span className="soft alert-sum">
          {alertText(alert, n, { popup: canPopup, email: !!email?.emailConfirmedAt })}
        </span>
        <ChevronDown className="soft turn h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {isOpen && (
        <div className="alert-body" id={body}>
          <div className="setting">
            <div className="min-w-0 flex-1">
              Sound
              <span className="soft block">One short sound for each chat, not for each message. None for the chat you are looking at.</span>
            </div>
            <Button variant="ghost" className="bg-[var(--fill)]" onClick={() => void playSound()}>
              <Play aria-hidden="true" /> Play
            </Button>
            <Switch on={alert.sound} label={`Sound for ${name}`} onChange={(sound) => onChange(() => ({ sound }))} />
          </div>
          {popups !== 'none' && (
            <div className="setting">
              <div className="min-w-0 flex-1">
                Pop-up
                <span className="soft block">{POPUP_TEXT[popups]}</span>
              </div>
              <Switch
                on={alert.popup && canPopup}
                disabled={!canPopup}
                label={`Pop-up for ${name}`}
                onChange={(popup) => onChange(() => ({ popup }))}
              />
            </div>
          )}
          {email && (
            <div className="setting">
              <div className="min-w-0 flex-1">
                Email
                <span className="soft block [overflow-wrap:anywhere]">
                  When a customer has waited {waitText(emailAfter)} and you have not been here. To {email.email}.
                </span>
              </div>
              <Switch on={alert.email} label={`Email for ${name}`} onChange={(on) => onChange(() => ({ email: on }))} />
            </div>
          )}
          {isAnyOn && (
            <div className="setting quiet">
              <div className="min-w-0 flex-1">
                <label htmlFor={`quiet-${n.id}`}>Quiet hours</label>
                <span className="soft block">
                  No alerts about customers or notes. {afterQuiet({ popup: alert.popup && canPopup, sound: alert.sound, email: alert.email && !!email?.emailConfirmedAt })}
                  {manages && email?.emailConfirmedAt && ' If a number stops, you still get an email.'}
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
                {/* An older server does not know this choice. */}
                {(n.hours !== undefined || alert.quiet === 'CLOSED') && <option value="CLOSED">When {name} is closed</option>}
                <option value="DAYS">On days I choose</option>
              </Select>
            </div>
          )}
          {isAnyOn && alert.quiet === 'CLOSED' && !n.hours?.isOn && (
            <div className="setting-more">
              <span className="min-w-0 flex-1 text-pretty">
                {name} has no working hours yet, so it is never quiet.{!manages && ' An owner or admin can set them.'}
              </span>
              {manages && (
                <Button asChild variant="outline">
                  <Link href={`/numbers/${n.id}/hours`}>Set working hours</Link>
                </Button>
              )}
            </div>
          )}
          {isAnyOn && alert.quiet === 'DAYS' && (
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
