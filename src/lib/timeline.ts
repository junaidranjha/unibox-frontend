import type { ChatGap, ConversationAssignmentInfo, Message, Note } from '@/types/api';
import type { OutgoingMessage } from './stores/inbox.store';

/** A message as shown: from the server, or our own copy while it is on its way. */
export interface ShownMessage extends Message {
  outgoing?: OutgoingMessage;
}

export type TimelineItem =
  | { kind: 'day'; key: string; at: string }
  | { kind: 'note'; key: string; note: Note }
  | { kind: 'event'; key: string; message: ShownMessage }
  /** Somebody gave the chat to the person who has it now. */
  | { kind: 'given'; key: string; given: ConversationAssignmentInfo }
  /** The number did not work for a while. */
  | { kind: 'gap'; key: string; gap: ChatGap }
  | {
      kind: 'message';
      key: string;
      message: ShownMessage;
      /** First and last of a run by the same person. */
      first: boolean;
      last: boolean;
      /** The newest message we sent, which shows its delivery state in words. */
      newestSent: boolean;
    };

const LOCAL_TYPES: [prefix: string, type: string][] = [
  ['image/', 'IMAGE'],
  ['video/', 'VIDEO'],
  ['audio/', 'AUDIO'],
];

function fromOutbox(m: OutgoingMessage, userId: string | undefined): ShownMessage {
  return {
    id: m.clientId,
    clientId: m.clientId,
    conversationId: m.conversationId,
    direction: 'OUTBOUND',
    type: m.file
      ? LOCAL_TYPES.find(([prefix]) => m.file!.type.startsWith(prefix))?.[1] ?? 'DOCUMENT'
      : 'TEXT',
    text: m.text,
    deleted: false,
    contacts: [],
    fileName: m.file?.name,
    status: m.error ? 'FAILED' : 'PENDING',
    errorMessage: m.error,
    unconfirmed: false,
    canRetry: !m.refused,
    sentByUserId: userId,
    createdAt: m.createdAt,
    outgoing: m,
  };
}

/** Finished and missed calls are shown as events, not as something someone wrote. */
const isCall = (m: ShownMessage): boolean => m.type === 'SYSTEM' && !!m.label && /call$/i.test(m.label);

/** Put messages, team notes and messages on their way in one list, with day headings. */
export function buildTimeline(input: {
  messages: Message[];
  hasOlder: boolean;
  notes: Note[];
  outbox: OutgoingMessage[];
  gaps: ChatGap[];
  assignment: ConversationAssignmentInfo | null | undefined;
  userId: string | undefined;
}): TimelineItem[] {
  const { messages, hasOlder, notes, outbox, gaps, assignment, userId } = input;
  const oldest = messages[0]?.createdAt;
  // Older notes appear together with the messages around them.
  const isLoaded = (at: string): boolean => !hasOlder || !oldest || at >= oldest;
  const shownNotes = notes.filter((n) => isLoaded(n.createdAt));
  const given = assignment?.givenByName && isLoaded(assignment.assignedAt) ? assignment : null;
  const known = new Set(messages.map((m) => m.clientId).filter(Boolean));

  const entries: {
    at: string;
    message?: ShownMessage;
    note?: Note;
    given?: ConversationAssignmentInfo;
    gap?: ChatGap;
  }[] = [
    ...messages.map((message) => ({ at: message.createdAt, message })),
    ...shownNotes.map((note) => ({ at: note.createdAt, note })),
    ...(given ? [{ at: given.assignedAt, given }] : []),
    ...gaps.filter((g) => isLoaded(g.to)).map((gap) => ({ at: gap.to, gap })),
  ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  // Always last: this computer's clock may differ from the server's.
  for (const m of outbox) {
    if (!known.has(m.clientId)) entries.push({ at: m.createdAt, message: fromOutbox(m, userId) });
  }

  const sameRun = (a: ShownMessage | undefined, b: ShownMessage | undefined): boolean =>
    !!a &&
    !!b &&
    !isCall(a) &&
    !isCall(b) &&
    a.direction === b.direction &&
    (a.direction === 'INBOUND' || a.sentByUserId === b.sentByUserId) &&
    dayOf(a.createdAt) === dayOf(b.createdAt);
  const newestSent = entries.findLast(
    (e) => e.message?.direction === 'OUTBOUND' && !isCall(e.message),
  )?.message;

  const items: TimelineItem[] = [];
  let day = '';
  entries.forEach(({ at, message, note, given, gap }, i) => {
    if (dayOf(at) !== day) {
      day = dayOf(at);
      items.push({ kind: 'day', key: `day-${day}`, at });
    }
    if (given) {
      items.push({ kind: 'given', key: `given-${at}`, given });
    } else if (gap) {
      items.push({ kind: 'gap', key: `gap-${gap.id}`, gap });
    } else if (note) {
      items.push({ kind: 'note', key: note.id, note });
    } else if (message && isCall(message)) {
      items.push({ kind: 'event', key: message.id, message });
    } else if (message) {
      items.push({
        kind: 'message',
        // The same key before and after the server's copy arrives, so nothing jumps.
        key: message.clientId ?? message.id,
        message,
        first: !sameRun(entries[i - 1]?.message, message),
        last: !sameRun(message, entries[i + 1]?.message),
        newestSent: message === newestSent,
      });
    }
  });
  return items;
}

const dayOf = (iso: string): string => new Date(iso).toDateString();
