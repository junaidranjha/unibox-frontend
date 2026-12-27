import { Info, Smartphone } from 'lucide-react';
import { Section, SectionRow } from '@/components/dashboard/section';
import { useNow } from '@/lib/hooks/use-now';
import { formatPhone } from '@/lib/utils';
import { cityOf, daysOffText, localTime, weekGroups } from '@/lib/working-hours';
import type { NumberHours, WhatsAppNumber } from '@/types/api';

interface Props {
  number: WhatsAppNumber;
  hours: NumberHours;
  canSend: boolean;
  sends: boolean;
  /** What somebody else saved, for an owner or admin who has changes too. */
  isTheirs?: boolean;
}

/** For agents: words, not a form full of switches that do nothing. */
export function HoursWords({ number: n, hours, canSend, sends, isTheirs = false }: Props): JSX.Element {
  const now = useNow();
  return (
    <>
      <Section title="Working hours" description={isTheirs ? undefined : 'Only owners and admins can change this page.'}>
        {hours.isOn ? (
          <>
            {weekGroups(hours).map(({ days, text }) => (
              <Line key={days} name={days} text={text} />
            ))}
            <Line name="Time zone" text={`${cityOf(hours.timeZone)}, ${localTime(hours.timeZone, now).slice(11)} now`} />
          </>
        ) : (
          <Line name="Every day" text="Always open" />
        )}
      </Section>
      {hours.isOn && hours.daysOff.length > 0 && (
        <Section title="Days off">
          {hours.daysOff.map((d) => (
            <Line key={`${d.from} ${d.to} ${d.name}`} name={d.name} text={daysOffText(d)} />
          ))}
        </Section>
      )}
      {sends ? (
        <Section title="Automatic messages">
          <Line name="Welcome message" text={hours.welcome.isOn ? hours.welcome.text : 'Off'} />
          <Line name="Away message" text={hours.isOn && hours.away.isOn ? hours.away.text : 'Off'} />
        </Section>
      ) : (
        <NotFromHere number={n} canSend={canSend} />
      )}
    </>
  );
}

const Line = ({ name, text }: { name: string; text: string }): JSX.Element => (
  <SectionRow className="!min-h-0 !items-baseline">
    <span className="w-[110px] flex-none [overflow-wrap:anywhere] sm:w-[150px]">{name}</span>
    <span className="digits min-w-0 flex-1 whitespace-pre-line [overflow-wrap:anywhere]" dir="auto">
      {text}
    </span>
  </SectionRow>
);

/** Numbers for which we send no automatic messages, and what to do instead. */
export function NotFromHere({ number: n, canSend, canManage }: { number: WhatsAppNumber; canSend: boolean; canManage?: boolean }): JSX.Element | null {
  if (n.phoneApp) {
    return (
      <Section title="Automatic messages">
        <SectionRow className="!items-start">
          <Smartphone className="soft mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
          <span className="min-w-0 flex-1 text-pretty">
            <b className="block font-semibold">Set them on the phone, for free</b>
            <span className="soft">
              {canManage
                ? `Open WhatsApp Business on the phone with ${formatPhone(n.displayPhone)}, then Business tools, then “Greeting message” or “Away message”. The names can differ a little between phones.`
                : 'An owner or admin can set them in WhatsApp Business on the phone.'}{' '}
              We do not send any for this number, so customers never get two. When the phone answers by itself, the customer
              still counts as waiting here.
            </span>
          </span>
        </SectionRow>
      </Section>
    );
  }
  if (!canSend || n.provider !== 'UNOFFICIAL') return null;
  return (
    <Section title="Automatic messages">
      <SectionRow className="!items-start">
        <Info className="soft mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
        <span className="soft min-w-0 flex-1 text-pretty">
          Not offered on a number linked with a QR code, because they raise the risk that WhatsApp blocks it. You can still use
          the working hours for your quiet hours.
        </span>
      </SectionRow>
    </Section>
  );
}
