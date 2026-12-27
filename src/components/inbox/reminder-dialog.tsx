'use client';

import { addDays, addYears, format } from 'date-fns';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TimeSelect } from '@/components/ui/time-select';
import { contactName, firstName } from '@/lib/format';
import { alertOf, useAlerts } from '@/lib/hooks/use-alerts';
import { useConversationActions } from '@/lib/hooks/use-conversation-actions';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useHasApproved } from '@/lib/hooks/use-approved';
import { useIsAlone, useReader } from '@/lib/hooks/use-number-problems';
import { meanwhile, quietEnd, replyLimit, toCome, whenText } from '@/lib/reminder';
import { useInboxStore, type Reminding } from '@/lib/stores/inbox.store';
import { rowToFocus } from './hand-over-dialog';

const HELP = 'remind-help';
const close = (): void => useInboxStore.setState({ reminding: null });

/** Any day and time for "Remind me". */
export function ReminderDialog(): JSX.Element | null {
  const reminding = useInboxStore((s) => s.reminding);
  return reminding && <PickTime key={reminding.conversation.id} {...reminding} />;
}

function PickTime({ conversation: c, onSet }: Reminding): JSX.Element {
  const { setReminder } = useConversationActions();
  const isAlone = useIsAlone();
  const alerts = useAlerts().data;
  const number = useNumbers().data?.find((n) => n.id === c.whatsappNumberId);
  const reader = useReader();
  const hasApproved = useHasApproved(number);
  const [now] = useState(() => Date.now());
  const before = toCome(c)?.at;
  const [day, setDay] = useState(() => format(before ?? addDays(now, 1), 'yyyy-MM-dd'));
  const [time, setTime] = useState(() => (before ? format(before, 'HH:mm') : '09:00'));
  const [isWrong, setWrong] = useState(false);
  const next = useRef<HTMLElement>(undefined);

  const chosen = new Date(`${day}T${time}`).getTime();
  const problem = Number.isNaN(chosen)
    ? 'Choose a day and a time.'
    : chosen <= Date.now()
      ? 'That time is over. Choose a later one.'
      : chosen > addYears(now, 1).getTime()
        ? 'Choose a day within a year.'
        : null;

  function words(): string {
    if (problem) return problem;
    const at = new Date(chosen).toISOString();
    const said = [`The chat comes back ${whenText(at, now)}.`];
    const alert = alerts && number && alertOf(alerts, number.id);
    const quiet = alert && (alert.sound || alert.popup || alert.email) ? quietEnd(alert, number.hours, chosen) : null;
    if (quiet !== null && number) {
      said.push(`That is in your quiet hours for ${reader(number).name}, so we tell you ${quiet ? whenText(quiet, now) : 'when they end'}.`);
    }
    const limit = replyLimit(c, number, number && reader(number), hasApproved);
    if (limit && !limit.until) said.push(limit.text);
    else if (limit?.until && at > limit.until) said.push(`WhatsApp’s 24 hours to reply end ${whenText(limit.until, now)}. ${limit.text}`);
    return said.join(' ');
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-md" returnFocus={(opener) => next.current ?? opener ?? rowToFocus(c.id)}>
        <DialogHeader>
          <DialogTitle>Remind me about {firstName(contactName(c.contact))}’s chat</DialogTitle>
          <DialogDescription>{meanwhile(c, isAlone)}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (problem) {
              setWrong(true);
              document.getElementById(day === format(now, 'yyyy-MM-dd') ? 'remind-time' : 'remind-day')?.focus();
              return;
            }
            next.current = onSet?.();
            setReminder(c, new Date(chosen).toISOString());
            close();
          }}
        >
          <div>
            <div className="flex flex-wrap gap-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Label htmlFor="remind-day">Day</Label>
                <Input
                  id="remind-day"
                  type="date"
                  min={format(now, 'yyyy-MM-dd')}
                  max={format(addYears(now, 1), 'yyyy-MM-dd')}
                  value={day}
                  aria-invalid={isWrong && !!problem}
                  aria-describedby={HELP}
                  onChange={(e) => setDay(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="remind-time">Time</Label>
                <TimeSelect id="remind-time" label="Time" value={time} isWrong={isWrong && !!problem} onChange={setTime} />
              </div>
            </div>
            <p id={HELP} aria-live="polite" className={`mt-2 min-h-4 text-pretty text-xs ${isWrong && problem ? 'text-destructive' : 'soft'}`}>
              {words()}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit">Remind me</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
