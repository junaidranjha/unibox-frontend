import { PersonAvatar } from '@/components/ui/person-avatar';
import { useNow } from '@/lib/hooks/use-now';
import { formatPhone } from '@/lib/utils';
import { closedMoment, firstAnswer, localTime, nextOpening, OPENING_TIME, openingText, weekday } from '@/lib/working-hours';
import type { NumberHours, WhatsAppNumber } from '@/types/api';

const KINDS = [
  ['welcome', 'First message'],
  ['away', 'While closed'],
] as const;

interface Props {
  number: WhatsAppNumber;
  hours: NumberHours;
  business: string;
  shown: 'welcome' | 'away';
  onShow: (kind: 'welcome' | 'away') => void;
}

/** What the automatic messages look like on the phone of a customer. */
export function CustomerPreview({ number: n, hours, business, shown, onShow }: Props): JSX.Element {
  const now = localTime(hours.timeZone, useNow());
  const isAway = shown === 'away';
  const closed = hours.isOn ? closedMoment(hours, now) : null;
  // While it is closed a new customer gets only the away message. The welcome message is shown for when it opens.
  const isLater = !isAway && hours.welcome.isOn && firstAnswer(hours, now) === 'AWAY';
  const opens = isLater ? nextOpening(hours, now) : null;
  const at = (isAway ? closed : opens) ?? now;
  const isSent = isAway ? hours.isOn && hours.away.isOn && !!closed : hours.welcome.isOn && (!isLater || !!opens);
  const text = hours[shown].text.trim().replaceAll(OPENING_TIME, isAway ? openingText(hours, at) : OPENING_TIME);
  const why =
    isAway && !hours.isOn
      ? 'Set working hours first. Then you see here what customers get while you are closed.'
      : isAway && !closed
        ? 'You are never closed with these hours, so this message is never sent.'
        : isLater
          ? 'You are always closed with these hours, so new customers get the away message.'
        : `The ${isAway ? 'away' : 'welcome'} message is off. Customers get no automatic answer.`;
  return (
    <>
      <h2 id="preview-title" className="text-[15px] font-bold">
        What the customer sees
      </h2>
      <div className="segments !flex" role="group" aria-label="Which message">
        {KINDS.map(([kind, title]) => (
          <button key={kind} type="button" aria-pressed={shown === kind} onClick={() => onShow(kind)}>
            {title}
          </button>
        ))}
      </div>
      <div className="phone-view">
        <div className="phone-bar">
          <PersonAvatar name={business} size="s" />
          <span className="min-w-0">
            <b className="cut block font-semibold">{business}</b>
            <small className="soft digits block text-[11px]">{formatPhone(n.displayPhone)}</small>
          </span>
        </div>
        <div className="phone-chat">
          <span className="phone-day">{weekday(at)}</span>
          <p data-customer="">
            Hello, can we talk about Saturday?<small>{at.slice(11)}</small>
          </p>
          {isSent && (
            <p dir="auto">
              {text || <i>No text yet</i>}
              <small dir="ltr">{at.slice(11)}</small>
            </p>
          )}
        </div>
      </div>
      <p className="soft text-pretty text-xs">
        {isSent ? `If they write ${opens ? openingText(hours, now) : `${weekday(at)} at ${at.slice(11)}`}. WhatsApp shows it as a normal message from you.` : why}
      </p>
    </>
  );
}
