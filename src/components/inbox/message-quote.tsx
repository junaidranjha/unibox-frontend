'use client';

import { Reply } from 'lucide-react';
import { useState } from 'react';
import { resolveMediaUrl } from '@/lib/api/media';
import type { QuotedMessage } from '@/types/api';

/** Who wrote it, as this person says it. Null senderName: it was sent on the phone, and we know only the number. */
export function writerOf(
  m: Pick<QuotedMessage, 'direction' | 'sentByUserId' | 'senderName' | 'automatic'>,
  names: { customer: string; number: string; viewerId: string | undefined },
): string {
  if (m.direction === 'INBOUND') return names.customer;
  if (m.automatic === 'WELCOME') return 'Welcome message';
  if (m.automatic === 'AWAY') return 'Away message';
  if (m.sentByUserId && m.sentByUserId === names.viewerId) return 'You';
  return m.senderName ?? names.number;
}

/** The message that another one answers. Its words are always there. Pressing it goes to the original. */
export function MessageQuote({
  message,
  writer,
  onOpen,
  isOpening = false,
  inMenu = false,
}: {
  message: QuotedMessage | null;
  writer: string;
  onOpen?: () => void;
  /** The original is far back and still loading. */
  isOpening?: boolean;
  /** The message's menu has it too, so Tab passes it here. */
  inMenu?: boolean;
}): JSX.Element {
  const [isBroken, setBroken] = useState(false);
  if (!message) {
    return (
      <span className="quote" data-gone>
        <Reply aria-hidden="true" />
        <span>The original message is no longer available</span>
      </span>
    );
  }
  const inner = (
    <>
      <span>
        <span className="sr-only">In answer to </span>
        <b>{writer}</b>
        <span className="two-lines" dir="auto">
          {message.text || (message.label ?? KINDS[message.type] ?? 'Message')}
        </span>
      </span>
      {message.type === 'IMAGE' && message.mediaUrl && !isBroken && (
        // eslint-disable-next-line @next/next/no-img-element -- a signed link of our own server
        <img className="thumb" src={resolveMediaUrl(message.mediaUrl)} alt="" onError={() => setBroken(true)} />
      )}
    </>
  );
  return onOpen ? (
    <button type="button" className="quote" tabIndex={inMenu ? -1 : undefined} title="Show the original" aria-busy={isOpening} onClick={onOpen}>
      {inner}
    </button>
  ) : (
    <span className="quote">{inner}</span>
  );
}

const KINDS: Record<string, string> = { IMAGE: 'Photo', VIDEO: 'Video', AUDIO: 'Audio', DOCUMENT: 'Document' };
