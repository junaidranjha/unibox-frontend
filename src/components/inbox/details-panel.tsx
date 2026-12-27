'use client';

import { useQuery } from '@tanstack/react-query';
import { NumberTag } from '@/components/ui/number-mark';
import { PersonAvatar } from '@/components/ui/person-avatar';
import { copyText } from '@/lib/copy';
import { newChatsApi } from '@/lib/api/endpoints';
import { contactName, firstName, isUnnamed, previewLine, waitTime, whenWords } from '@/lib/format';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useNow } from '@/lib/hooks/use-now';
import { toCome, whenShort } from '@/lib/reminder';
import { replyUntil } from '@/lib/reply-time';
import { useDismiss } from '@/lib/hooks/use-dismiss';
import { useUiStore } from '@/lib/stores/ui.store';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { formatPhone } from '@/lib/utils';
import type { Conversation } from '@/types/api';
import { HiddenNumberDetails, NumberHiddenLabel } from './hidden-number';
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
  const reminder = toCome(c);
  // Whoever wrote first said that this customer agreed to it. Most customers write first themselves, and then there is none.
  // What was said for another number does not count for this one.
  const permission = useQuery({
    queryKey: ['permission', c.id],
    queryFn: () => newChatsApi.permissions(c.id),
    staleTime: 60_000,
    retry: false,
  }).data?.find((p) => p.whatsappNumberId === c.whatsappNumberId);
  const rows: [string, React.ReactNode][] = [
    ['Number', <NumberTag key="number" number={numberOf(c)} />],
    ['Assigned to', c.assignment ? (c.assignment.userId === viewerId ? 'You' : c.assignment.userName) : 'No one'],
    ['Status', c.status === 'RESOLVED' ? 'Resolved' : 'Open'],
    ...(c.waitingSince && c.status !== 'RESOLVED'
      ? [['Waiting for a reply', waitTime(c.waitingSince, now)] as [string, string]]
      : []),
    ...(until ? [until] : []),
    ...(reminder ? [['Reminder', whenShort(reminder.at, now)] as [string, string]] : []),
    ...(permission
      ? [[
          'Agreed to messages',
          <span key="agreed" className="soft wraps">
            {permission.userId === viewerId ? 'You' : permission.name ? <bdi>{firstName(permission.name)}</bdi> : 'Somebody who left'} ticked it,{' '}
            {whenWords(permission.at, now)}
          </span>,
        ] as [string, React.ReactNode]]
      : []),
  ];

  return (
    <aside className="details thin-scroll" aria-label="Customer details">
      <header className="flex flex-col items-center text-center">
        <PersonAvatar name={contactName(c.contact)} size="l" />
        <h2 className="mt-2 max-w-full break-words text-[17px] font-bold leading-tight" dir="auto">
          {contactName(c.contact)}
        </h2>
        {c.contact.hidden ? (
          <NumberHiddenLabel />
        ) : (
          !isUnnamed(c.contact) && <span className="soft digits">{formatPhone(c.contact.waId)}</span>
        )}
        {c.contact.numberShared && (
          <button type="button" className="pill mt-2.5" onClick={() => void copyText(formatPhone(c.contact.waId), 'Number copied')}>
            Copy number
          </button>
        )}
      </header>
      {c.contact.hidden && <HiddenNumberDetails conversation={c} number={numberOf(c)} now={now} />}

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
