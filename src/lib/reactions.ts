import type { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Message, ReactionBy } from '@/types/api';
import { refetchLatest } from './api/cache';
import { conversationsApi } from './api/endpoints';
import { apiErrorCode, apiErrorMessage, apiErrorStatus } from './api/errors';
import { changeMessage, fetchMessage, findMessage } from './api/messages';
import { firstName } from './format';
import { putMessage } from './outbox';
import { useAuthStore } from './stores/auth.store';
import { offerUndo } from './undo';

/** WhatsApp's own six. */
export const QUICK_EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

/** Who gave the one reaction of this number. WhatsApp does not say who it was on the phone. */
export function reactorName(by: ReactionBy | null | undefined, viewerId: string | undefined): string {
  if (!by) return 'On the phone';
  if (by.userId && by.userId === viewerId) return 'You';
  return by.name ? firstName(by.name) : 'A teammate';
}

export const isOwnReaction = (m: Message, viewerId: string | undefined): boolean =>
  !!m.ownReaction && !!viewerId && m.ownReactionBy?.userId === viewerId;

interface Change {
  /** Null takes it away. */
  emoji: string | null;
  viewerId: string;
  /** Whose reaction this gives back. */
  undoes?: { by: ReactionBy | null | undefined };
}

/** The last change per message, so they reach WhatsApp in the order they were made. */
const queues = new Map<string, Promise<void>>();

/** Show a reaction at once and send it in the background. */
export function react(qc: QueryClient, before: Message, change: Change): void {
  const { emoji, viewerId, undoes } = change;
  changeMessage(qc, before, {
    ownReaction: emoji,
    ownReactionBy: !emoji ? null : undoes ? undoes.by : { userId: viewerId, name: null },
  });
  const current: Promise<void> = (queues.get(before.id) ?? Promise.resolve())
    .then(() => post(qc, before, change, () => queues.get(before.id) === current))
    .finally(() => {
      if (queues.get(before.id) === current) queues.delete(before.id);
    });
  queues.set(before.id, current);
}

async function post(qc: QueryClient, before: Message, change: Change, isNewest: () => boolean): Promise<void> {
  const { id, conversationId, ownReaction: was, ownReactionBy: by } = before;
  const { emoji, viewerId, undoes } = change;
  if (useAuthStore.getState().user?.id !== viewerId) return; // somebody else uses this tab now
  const again = (next: Change): void => react(qc, findMessage(qc, conversationId, id) ?? before, next);
  try {
    const saved = await conversationsApi.react(conversationId, id, { emoji, undo: undoes ? true : undefined });
    if (!isNewest()) return;
    putMessage(qc, saved);
    // Your own is one click away. Only what a teammate or the phone did needs a way back.
    if (!was || undoes || isOwnReaction(before, viewerId)) return;
    const taken = by ? `${reactorName(by, viewerId)}’s ${was}` : `the ${was} from the phone`;
    offerUndo(conversationId, emoji ? `Your ${emoji} replaced ${taken}` : `Removed ${taken}`, () =>
      again({ emoji: was, viewerId, undoes: { by } }),
    );
  } catch (err) {
    if (!isNewest()) return;
    changeMessage(qc, before, { ownReaction: was, ownReactionBy: by });
    void fetchMessage(qc, conversationId, id).catch(() => undefined); // it can have changed since
    const status = apiErrorStatus(err) ?? 0;
    if (apiErrorCode(err) === 'REPLY_TIME_OVER') refetchLatest(qc, ['conversation', conversationId]);
    // 422 is the server's word for a refusal that can pass.
    const canRetry = !status || status === 422 || status === 429 || status >= 500;
    toast.error(`Your reaction was not sent. ${apiErrorMessage(err, 'Check your connection.', 'Try again in a moment.')}`, {
      action: canRetry ? { label: 'Try again', onClick: () => again(change) } : undefined,
    });
  }
}
