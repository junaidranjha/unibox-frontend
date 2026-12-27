'use client';

import { AppWindow, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import { Strip } from '@/components/inbox/strip';
import { plural } from '@/lib/format';
import { askForPopups, soundIsOn } from '@/lib/live-alerts';
import { playSound } from '@/lib/sound';
import { useAlertStore } from '@/lib/stores/alert.store';

type Notice = 'ask' | 'silent';

/**
 * We ask for pop-ups only after somebody missed messages, so that they know what for. And we say that sound is
 * off only after a message came without it: every page starts silent until the first click or key.
 */
export const useAlertNotice = (): Notice | null =>
  useAlertStore((s) => (s.popups === 'default' && s.missed.length > 0 ? 'ask' : s.isSilent ? 'silent' : null));

export const turnPopupsOn = async (): Promise<void> => {
  if ((await askForPopups()) !== 'denied') return;
  toast.message('Blocked. Your other alerts still work. You can change this in Settings');
};

export const turnSoundOn = async (): Promise<void> => {
  if (!(await playSound())) return void toast.error('Your browser did not let us play a sound. Is it allowed for this page?');
  soundIsOn();
  toast.success('Sound is on');
};

export function AlertStrip({ notice, onGone }: { notice: Notice; onGone: () => void }): JSX.Element {
  const { missed, isAsking, isUnanswered, askLater } = useAlertStore();
  if (notice === 'silent') {
    return (
      <Strip
        icon={Volume2}
        title="Sound is off until you click."
        short={['', 'Sound is off until you click']}
        text="Your browser wants one click or key on this page first, each time you open it."
      >
        <button type="button" className="pill" onClick={() => void turnSoundOn().then(onGone)}>
          Turn sound on
        </button>
      </Strip>
    );
  }
  const [title, text] = isAsking
    ? ['Your browser is asking now.', 'Choose “Allow” to get a pop-up when a customer writes.']
    : isUnanswered
      ? ['Your browser got no answer.', 'Pop-ups are still off. It can ask you again.']
      : [`${plural(missed.length, 'customer')} wrote while you were looking at something else.`, 'Do you want a pop-up when that happens?'];
  return (
    <Strip icon={AppWindow} title={title} short={['', title]} text={text}>
      {!isAsking && (
        <>
          <button
            type="button"
            className="pill"
            onClick={() => {
              onGone();
              void turnPopupsOn();
            }}
          >
            Turn on pop-ups
          </button>
          <button
            type="button"
            className="pill"
            data-quiet=""
            onClick={() => {
              onGone();
              askLater();
              toast.message('You can turn on pop-ups later in Settings');
            }}
          >
            Not now
          </button>
        </>
      )}
    </Strip>
  );
}
