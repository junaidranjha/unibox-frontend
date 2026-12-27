'use client';

import { CalendarOff, Clock, CreditCard, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Section, SectionRow } from '@/components/dashboard/section';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { TimeSelect } from '@/components/ui/time-select';
import { DAYS, WEEK } from '@/lib/alerts';
import { useFocusWhenLost } from '@/lib/hooks/use-focus-when-lost';
import { autoCost } from '@/lib/free-replies';
import { useFreeReplies } from '@/lib/hooks/use-free-replies';
import { useNow } from '@/lib/hooks/use-now';
import { numberName } from '@/lib/number-name';
import {
  cityOf,
  dayOf,
  daysOffText,
  dayText,
  hoursText,
  localTime,
  OPENING_TIME,
  withBreak,
  withoutBreak,
  zonesByRegion,
  type Problems,
} from '@/lib/working-hours';
import type { NumberHours, OpenDay, WhatsAppNumber } from '@/types/api';
import { DaysOffDialog } from './days-off-dialog';
import { NotFromHere } from './hours-words';

/** Characters in a message. The server refuses more. */
const LONGEST = 1000;

interface Props {
  number: WhatsAppNumber;
  hours: NumberHours;
  all: WhatsAppNumber[];
  canSend: boolean;
  /** Whether we send welcome and away messages on this number. */
  sends: boolean;
  problems: Problems;
  onChange: (change: (old: NumberHours) => Partial<NumberHours>) => void;
  /** Somebody works on this message. */
  onMessage: (kind: 'welcome' | 'away') => void;
}

export function HoursForm({ number: n, hours, all, canSend, sends, problems, onChange, onMessage }: Props): JSX.Element {
  const now = useNow();
  const cost = autoCost(useFreeReplies().of(n));
  const [isAdding, setAdding] = useState(false);
  // Some buttons go when they are pressed. The keyboard goes on from what replaces them.
  const next = useRef('');
  const focusIfLost = useFocusWhenLost(() => document.getElementById(next.current)?.focus());
  const thenFocus = (id: string): void => {
    next.current = id;
    focusIfLost();
  };

  const setDay = (day: number, more: (old: OpenDay) => OpenDay): void =>
    onChange((old) => ({ week: old.week.map((d) => (d.day === day ? more(d) : d)) }));
  const open = WEEK.map((day) => dayOf(hours, day)).filter((d) => d.open);
  const differ = new Set(open.map(dayText)).size > 1;
  const donor = !hours.isOn && all.find((o) => o.id !== n.id && o.hours?.isOn);
  const zones = useMemo(() => zonesByRegion(hours.timeZone), [hours.timeZone]);
  const welcomes = sends && hours.welcome.isOn;
  const answersAway = sends && hours.isOn && hours.away.isOn;

  return (
    <>
      <Section
        title="Working hours"
        description="Nothing is sent to customers because of these hours alone. Your quiet hours can follow them."
      >
        <SectionRow>
          <span className="min-w-0 flex-1 text-pretty">
            <b className="block font-semibold">Set working hours</b>
            <span className="soft">{hours.isOn ? hoursText(hours) : 'Off: this number counts as always open.'}</span>
          </span>
          <Switch id="hours-on" on={hours.isOn} label="Set working hours" onChange={(isOn) => onChange(() => ({ isOn }))} />
        </SectionRow>
        {donor && donor.hours && (
          <SectionRow>
            <span className="soft min-w-0 flex-1">{numberName(donor, all)} has hours already.</span>
            <Button
              variant="outline"
              onClick={() => {
                const { timeZone, week, daysOff } = donor.hours!;
                const today = localTime(timeZone, now).slice(0, 10);
                onChange(() => ({ isOn: true, timeZone, week, daysOff: daysOff.filter((d) => d.to >= today) }));
                thenFocus('hours-on');
              }}
            >
              Use the same
            </Button>
          </SectionRow>
        )}
        {hours.isOn && (
          <>
            {WEEK.map((day) => (
              <DayRow
                key={day}
                day={dayOf(hours, day)}
                problem={problems[`day-${day}`]}
                onChange={(more) => setDay(day, more)}
                thenFocus={thenFocus}
              />
            ))}
            {differ && (
              <SectionRow>
                <Button
                  variant="outline"
                  onClick={() => {
                    onChange((old) => ({ week: old.week.map((d) => (d.open ? { ...open[0], day: d.day } : d)) }));
                    thenFocus(`t-${open[0].day}-from`);
                  }}
                >
                  Use {DAYS[open[0].day]}’s hours on every open day
                </Button>
              </SectionRow>
            )}
            <SectionRow className="max-[760px]:flex-wrap">
              <label htmlFor="zone" className="min-w-0 flex-1 max-[760px]:basis-full">
                Time zone
                <span className="soft digits block">It is {localTime(hours.timeZone, now).slice(11)} there now.</span>
              </label>
              <span className="w-56 max-[760px]:w-full">
                <Select id="zone" value={hours.timeZone} onChange={(e) => onChange(() => ({ timeZone: e.target.value }))}>
                  {zones.map(([region, names]) => (
                    <optgroup key={region} label={region}>
                      {names.map((zone) => (
                        <option key={zone} value={zone}>
                          {cityOf(zone)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              </span>
            </SectionRow>
          </>
        )}
      </Section>

      {hours.isOn && (
        <Section
          title="Days off"
          description="Closed all day, whatever the week above says."
          action={
            <Button id="add-off" variant="outline" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" /> Add days off
            </Button>
          }
        >
          {hours.daysOff.length === 0 && <SectionRow className="soft">No days off yet.</SectionRow>}
          {hours.daysOff.map((d) => (
            <SectionRow key={`${d.from} ${d.to}`}>
              <CalendarOff className="soft h-4 w-4 flex-none" aria-hidden="true" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {d.name}
                <span className="soft digits block">{daysOffText(d)}</span>
              </span>
              <IconButton
                label={`Remove ${d.name}, ${daysOffText(d)}`}
                className="touch-target"
                onClick={() => {
                  onChange((old) => ({ daysOff: old.daysOff.filter((o) => o !== d) }));
                  thenFocus('add-off');
                }}
              >
                <Trash2 className="h-4 w-4" />
              </IconButton>
            </SectionRow>
          ))}
        </Section>
      )}

      {sends ? (
        <Section
          title="Automatic messages"
          description="Off until you turn them on."
          footnote={
            (welcomes || answersAway) && (
              <div className="grid gap-2 pt-0.5">
                {cost && (
                  <p className="flex gap-2">
                    <CreditCard className="mt-px h-3.5 w-3.5 flex-none" aria-hidden="true" />
                    <span className="digits">
                      <b className="font-semibold text-foreground">They count as replies.</b> {cost}
                    </span>
                  </p>
                )}
                <p className="flex gap-2">
                  <Clock className="mt-px h-3.5 w-3.5 flex-none" aria-hidden="true" />
                  <span>
                    <b className="font-semibold text-foreground">The chat still waits for you.</b> An automatic message does not
                    take it off “Needs reply”.
                  </span>
                </p>
              </div>
            )
          }
        >
          <MessageRows
            kind="welcome"
            title="Welcome message"
            text="Once, to someone who writes for the first time since you connected this number."
            hours={hours}
            problem={problems.welcome}
            onChange={onChange}
            onMessage={onMessage}
          />
          <MessageRows
            kind="away"
            title="Away message"
            text={
              hours.isOn
                ? 'Once each time you are closed, to a customer who writes then. Not while somebody is already answering, and a new customer gets only this one.'
                : 'Tells customers when you open again. Set working hours first.'
            }
            disabled={!hours.isOn}
            hours={hours}
            problem={problems.away}
            onChange={onChange}
            onMessage={onMessage}
          />
        </Section>
      ) : (
        <NotFromHere number={n} canSend={canSend} canManage />
      )}

      {isAdding && (
        <DaysOffDialog
          today={localTime(hours.timeZone, now).slice(0, 10)}
          list={hours.daysOff}
          onAdd={(days) => {
            onChange((old) => ({ daysOff: [...old.daysOff, days].sort((a, b) => a.from.localeCompare(b.from)) }));
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

function DayRow({
  day: d,
  problem,
  onChange,
  thenFocus,
}: {
  day: OpenDay;
  problem: string | undefined;
  onChange: (change: (old: OpenDay) => OpenDay) => void;
  thenFocus: (id: string) => void;
}): JSX.Element {
  const name = DAYS[d.day];
  const id = (part: string): string => `t-${d.day}-${part}`;
  const hasBreak = d.from2 !== null && d.to2 !== null;
  const time = (key: 'from' | 'to' | 'from2' | 'to2', label: string): JSX.Element => (
    <TimeSelect
      id={id(key)}
      label={`${name} ${label}`}
      value={d[key] ?? '00:00'}
      isWrong={!!problem}
      onChange={(value) => onChange((old) => ({ ...old, [key]: value }))}
    />
  );
  return (
    <SectionRow className="day-row">
      <Switch on={d.open} label={`Open on ${name}`} onChange={(open) => onChange((old) => ({ ...old, open }))} />
      <span className="day-name">{name}</span>
      {!d.open ? (
        <span className="soft">Closed</span>
      ) : (
        <span className="day-pairs">
          <span className="day-times">
            {time('from', 'from')}
            <span className="soft">to</span>
            {time('to', hasBreak ? 'until the break' : 'to')}
            {!hasBreak && d.to <= d.from && !problem && <span className="soft text-xs">{d.to === '00:00' ? 'midnight' : 'next day'}</span>}
            {!hasBreak && withBreak(d) && (
              <button
                type="button"
                id={id('break')}
                className="fact rounded-full bg-[var(--fill)] px-2.5 hover:bg-[var(--fill-strong)]"
                aria-label={`Add a break on ${name}`}
                onClick={() => {
                  onChange((old) => withBreak(old) ?? old);
                  thenFocus(id('to'));
                }}
              >
                <Plus aria-hidden="true" /> Break
              </button>
            )}
          </span>
          {hasBreak && (
            <span className="day-times">
              {time('from2', 'after the break from')}
              <span className="soft">to</span>
              {time('to2', 'to')}
              {d.to2! <= d.from2! && !problem && <span className="soft text-xs">{d.to2 === '00:00' ? 'midnight' : 'next day'}</span>}
              <IconButton
                label={`Remove the break on ${name}`}
                className="touch-target"
                onClick={() => {
                  onChange(withoutBreak);
                  thenFocus(id('break'));
                }}
              >
                <X className="h-3.5 w-3.5" />
              </IconButton>
            </span>
          )}
        </span>
      )}
      {d.open && problem && (
        <span className="day-problem text-destructive" role="alert">
          {problem}
        </span>
      )}
    </SectionRow>
  );
}

function MessageRows({
  kind,
  title,
  text,
  disabled = false,
  hours,
  problem,
  onChange,
  onMessage,
}: Pick<Props, 'hours' | 'onChange' | 'onMessage'> & {
  kind: 'welcome' | 'away';
  title: string;
  text: string;
  disabled?: boolean;
  problem: string | undefined;
}): JSX.Element {
  const message = hours[kind];
  const isOn = message.isOn && !disabled;
  const area = useRef<HTMLTextAreaElement>(null);
  const length = message.text.length;
  const set = (more: Partial<typeof message>): void => {
    onChange((old) => ({ [kind]: { ...old[kind], ...more } }));
    onMessage(kind);
  };
  return (
    <>
      <SectionRow>
        <span className="min-w-0 flex-1 text-pretty">
          <b className="block font-semibold">{title}</b>
          <span className="soft">{text}</span>
        </span>
        <Switch on={isOn} disabled={disabled} label={title} onChange={(on) => set({ isOn: on })} />
      </SectionRow>
      {isOn && (
        <SectionRow className="!border-t-0 !pt-0">
          <div className="min-w-0 flex-1">
            <textarea
              ref={area}
              rows={3}
              maxLength={LONGEST}
              dir="auto"
              aria-label={`Text of the ${title.toLowerCase()}`}
              aria-invalid={!!problem}
              aria-describedby={problem ? `${kind}-problem` : undefined}
              className="block min-h-[80px] w-full resize-y rounded-md border border-input bg-[var(--field)] px-3 py-2 text-base leading-[1.45] aria-[invalid=true]:border-destructive sm:text-sm"
              value={message.text}
              onFocus={() => onMessage(kind)}
              onChange={(e) => set({ text: e.target.value })}
            />
            {problem && (
              <p id={`${kind}-problem`} role="alert" className="mt-1.5 text-xs text-destructive">
                {problem}
              </p>
            )}
            <p role="status" className="soft digits text-xs">
              {/* Pasting more than fits cuts the end off without a word. */}
              {length >= LONGEST ? (
                <span className="mt-1.5 block font-medium text-foreground">Only 1,000 characters fit. Look whether the end is missing.</span>
              ) : (
                length >= LONGEST - 100 && <span className="mt-1.5 block">{length} of 1,000</span>
              )}
            </p>
            {kind === 'away' && message.text.includes(OPENING_TIME) && (
              <p className="soft mt-1.5 text-xs">The time is written in English, for example: tomorrow at 09:00.</p>
            )}
            {kind === 'away' && !message.text.includes(OPENING_TIME) && (
              <Button
                variant="outline"
                className="mt-2"
                onClick={() => {
                  set({ text: `${message.text.trimEnd()} We open again ${OPENING_TIME}.`.trimStart() });
                  area.current?.focus();
                }}
              >
                <Plus aria-hidden="true" /> Add opening time
              </Button>
            )}
          </div>
        </SectionRow>
      )}
    </>
  );
}
