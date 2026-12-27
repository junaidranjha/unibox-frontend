import { useQuery } from '@tanstack/react-query';
import { configApi } from '@/lib/api/endpoints';
import { canSend } from '@/lib/number-problems';
import type { ShownMessage } from '@/lib/timeline';
import type { Conversation, WhatsAppNumber } from '@/types/api';

/** WhatsApp allows reactions for this long, and can leave out a quote of something older. */
export const REACT_MS = 30 * 24 * 60 * 60_000;

export interface MessageTools {
  canQuote: boolean;
  canReact: boolean;
}

/**
 * What can be done with a message. Null where answering one message and reacting do not exist at all: on
 * QR numbers, and while they are switched off.
 */
export function useMessageTools(
  conversation: Conversation,
  number: WhatsAppNumber | undefined,
  now: number,
): ((message: ShownMessage) => MessageTools) | null {
  const config = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  if (!config.data?.replyTools?.enabled || !number || number.provider === 'UNOFFICIAL') return null;
  const works = canSend(number) && conversation.canReply;
  return (m) => {
    const isThere = works && !m.outgoing && !m.deleted;
    return {
      canQuote: isThere && conversation.status !== 'RESOLVED' && m.status !== 'FAILED' && m.status !== 'PENDING',
      canReact: isThere && m.direction === 'INBOUND' && now - new Date(m.createdAt).getTime() < REACT_MS,
    };
  };
}
