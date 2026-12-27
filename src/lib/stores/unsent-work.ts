import { useInboxStore } from './inbox.store';

/**
 * Keeps unsent text and the open chat through a reload of this tab. Session storage belongs to the
 * tab and is gone when it closes. Chosen files cannot be stored; leaving with one asks first.
 */
const KEY = 'unibox.unsent';

type InboxState = ReturnType<typeof useInboxStore.getState>;
type Kept = Pick<
  InboxState,
  | 'selectedConversationId' | 'numberFilter' | 'scope' | 'drafts' | 'noteDrafts' | 'asks' | 'approvedForms' | 'blankValues' | 'putBack' | 'quotes'
  | 'outbox' | 'joinedAway' | 'newChat'
>;

const kept = (s: InboxState): Kept => ({
  selectedConversationId: s.selectedConversationId,
  numberFilter: s.numberFilter,
  scope: s.scope,
  drafts: s.drafts,
  noteDrafts: s.noteDrafts,
  asks: s.asks,
  approvedForms: s.approvedForms,
  blankValues: s.blankValues,
  putBack: s.putBack,
  quotes: s.quotes,
  outbox: s.outbox,
  joinedAway: s.joinedAway,
  newChat: s.newChat,
});

/** Bring back what this same person left in this tab. */
export function restoreWork(owner: string): void {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as (Kept & { owner: string }) | null;
    if (!saved) return;
    const { owner: savedBy, ...work } = saved;
    if (savedBy === owner) useInboxStore.setState(work);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage can be blocked: nothing to bring back */
  }
}

export function forgetWork(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing was stored */
  }
}

/** Save on every change. Returns a function that stops it. */
export function keepWork(owner: string): () => void {
  return useInboxStore.subscribe((state, before) => {
    const work = kept(state);
    const old = kept(before);
    if ((Object.keys(work) as (keyof Kept)[]).every((key) => work[key] === old[key])) return;
    try {
      const outbox = work.outbox.filter((m) => !m.file);
      sessionStorage.setItem(KEY, JSON.stringify({ owner, ...work, outbox }));
    } catch {
      /* full or blocked: the text is still on screen */
    }
  });
}
