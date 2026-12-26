'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { areAlike, dayAfter, DAYS, inOrder, shortDay, WEEK, withDay } from '@/lib/alerts';
import type { QuietDay } from '@/types/api';

const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

interface Props {
  days: QuietDay[];
  onChange: (change: (days: QuietDay[]) => QuietDay[]) => void;
  /** Said with a way back, because it changes several days at once. */
  onSame: (like: QuietDay) => void;
}

/** Seven day buttons, then one line for each chosen day. */
export function QuietDays({ days: chosen, onChange, onSame }: Props): JSX.Element {
  const days = inOrder(chosen);
  const buttons = useRef<HTMLDivElement>(null);
  const change = (next: QuietDay): void => onChange((old) => old.map((d) => (d.day === next.day ? next : d)));
  const first = days[0];
  return (
    <div className="quiet-days">
      <div ref={buttons} className="day-buttons" role="group" aria-label="Quiet days">
        {WEEK.map((day) => {
          const isOn = days.some((d) => d.day === day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={isOn}
              aria-label={DAYS[day]}
              onClick={() => onChange((old) => (isOn ? old.filter((d) => d.day !== day) : withDay(old, day)))}
            >
              {shortDay(day)}
            </button>
          );
        })}
      </div>
      {days.length === 0 && <p className="soft">Choose the days that should be quiet.</p>}
      {days.map((d) => (
        <DayLine key={d.day} day={d} goesOn={!!days.find((o) => o.day === dayAfter(d.day))?.all} onChange={change} />
      ))}
      {days.length === 7 && days.every((d) => d.all) && (
        <p className="text-pretty">
          <b className="font-semibold">Every day is quiet, all day.</b> You never get alerts about customers.
        </p>
      )}
      {days.length > 0 && (
        <p className="soft text-pretty">
          These are times in {Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ')}, as on this device.
        </p>
      )}
      {!areAlike(days) && (
        <Button
          variant="outline"
          className="h-auto min-h-[30px] whitespace-normal py-1 touch:h-auto touch:min-h-11"
          onClick={() => {
            onSame(first);
            buttons.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus(); // this button goes
          }}
        >
          Same as {DAYS[first.day]} on all chosen days
        </Button>
      )}
    </div>
  );
}

function DayLine({ day: saved, goesOn, onChange }: { day: QuietDay; goesOn: boolean; onChange: (day: QuietDay) => void }): JSX.Element {
  // A time that starts and ends at once is on the way to another one, so it is only kept here.
  // It is dropped as soon as something else is saved for this day.
  const [draft, setDraft] = useState<{ instead: QuietDay; day: QuietDay } | null>(null);
  const isWrong = draft?.instead === saved;
  const d = isWrong ? draft.day : saved;
  const name = DAYS[d.day];
  const next = DAYS[dayAfter(d.day)];
  const set = (more: Partial<QuietDay>): void => {
    const changed = { ...d, ...more };
    if (!changed.all && changed.from === changed.to) return setDraft({ instead: saved, day: changed });
    setDraft(null);
    onChange(changed);
  };
  return (
    <div className="quiet-day">
      <span className="day-name">{name}</span>
      <Select
        aria-label={`${name}: all day or at times`}
        value={d.all ? 'all' : 'times'}
        onChange={(e) => set({ all: e.target.value === 'all' })}
      >
        <option value="all">All day</option>
        <option value="times">At times</option>
      </Select>
      {d.all && goesOn && <span className="soft">and on into the next day</span>}
      {d.all && !goesOn && (
        <span className="quiet-times">
          <span className="soft">until {next}</span>
          <TimeSelect label={`${name}: quiet until ${next} at`} value={d.until} onChange={(until) => set({ until })} />
        </span>
      )}
      {!d.all && (
        <span className="quiet-times">
          <TimeSelect label={`${name} from`} value={d.from} isWrong={isWrong} onChange={(from) => set({ from })} />
          <span className="soft">to</span>
          <TimeSelect label={`${name} to`} value={d.to} isWrong={isWrong} onChange={(to) => set({ to })} />
          {d.to < d.from && <span className="soft text-xs">next day</span>}
        </span>
      )}
      {isWrong && (
        <span className="basis-full text-destructive" role="alert">
          Not saved yet: it starts and ends at the same time.
        </span>
      )}
    </div>
  );
}

/** Half hours, written as everywhere here. The browser's own field follows the language of the computer. */
function TimeSelect({ label, value, isWrong, onChange }: { label: string; value: string; isWrong?: boolean; onChange: (time: string) => void }): JSX.Element {
  const times = HALF_HOURS.includes(value) ? HALF_HOURS : [...HALF_HOURS, value].sort();
  return (
    <Select aria-label={label} aria-invalid={isWrong || undefined} className="digits w-[92px]" value={value} onChange={(e) => onChange(e.target.value)}>
      {times.map((t) => (
        <option key={t}>{t}</option>
      ))}
    </Select>
  );
}
