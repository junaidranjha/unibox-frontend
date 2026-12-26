'use client';

import { NumberTag } from '@/components/ui/number-mark';
import { PersonAvatar } from '@/components/ui/person-avatar';
import { contactName, isUnnamed, previewLine, waitTime } from '@/lib/format';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useNow } from '@/lib/hooks/use-now';
import { replyUntil } from '@/lib/reply-time';
import { useDismiss } from '@/lib/hooks/use-dismiss';
import { useUiStore } from '@/lib/stores/ui.store';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { formatPhone } from '@/lib/utils';
import type { Conversation } from '@/types/api';
import { LabelPicker } from './label-picker';

export function DetailsPanel({
  conversation: c,
  related,
}: {
  conversation: Conversation;
  related: Conversation[];
}): JSX.Element {
  const numbers = useNumbers();
  const now = useNow();
  const viewerId = useAuthStore((s) => s.user?.id);
  const setSelected = useInboxStore((s) => s.setSelected);
  const closeOverlay = useUiStore((s) => s.closeOverlay);
  useDismiss('details', true, () => closeOverlay('details'));
  const numberOf = (chat: Conversation) => numbers.data?.find((n) => n.id === chat.whatsappNumberId);
  const until = replyUntil(c, now);
  const rows: [string, React.ReactNode][] = [
    ['Number', <NumberTag key="number" number={numberOf(c)} />],
    ['Assigned to', c.assignment ? (c.assignment.userId === viewerId ? 'You' : c.assignment.userName) : 'No one'],
    ['Status', c.status === 'RESOLVED' ? 'Resolved' : 'Open'],
    ...(c.waitingSince && c.status !== 'RESOLVED'
      ? [['Waiting for a reply', waitTime(c.waitingSince, now)] as [string, string]]
      : []),
    ...(until ? [until] : []),
  ];

  return (
    <aside className="details thin-scroll" aria-label="Customer details">
      <header className="flex flex-col items-center text-center">
        <PersonAvatar name={contactName(c.contact)} size="l" />
        <h2 className="mt-2 max-w-full break-words text-[17px] font-bold leading-tight" dir="auto">
          {contactName(c.contact)}
        </h2>
        {!isUnnamed(c.contact) && <span className="soft digits">{formatPhone(c.contact.waId)}</span>}
      </header>

      <h3>This chat</h3>
      <div className="group">
        {rows.map(([name, value]) => (
          <div key={name}>
            <span className="flex-none">{name}</span>
            {typeof value === 'string' ? <span className="soft cut">{value}</span> : value}
          </div>
        ))}
      </div>

      {related.length > 0 && (
        <>
          <h3>Same customer, another number</h3>
          {related.map((other) => (
            <button key={other.id} type="button" className="group" onClick={() => setSelected(other.id)}>
              <NumberTag number={numberOf(other)} />
              <span className="cut soft" dir="auto">
                {previewLine(other, viewerId, numberOf(other)).text}
              </span>
            </button>
          ))}
        </>
      )}

      <h3>Labels</h3>
      <LabelPicker conversation={c} />
    </aside>
  );
}
