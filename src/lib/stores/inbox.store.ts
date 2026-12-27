'use client';

import { create } from 'zustand';
import type { Conversation, ConversationScope, KnownPerson, Quote, SentApproved } from '@/types/api';

/** An approved message that is being filled in. */
export interface ApprovedForm {
  id: string;
  /** To say which one it was when it is gone. */
  name: string;
  values: Record<string, string>;
  /** The approved message that already waited for an answer when this person last looked. */
  afterId: string | null;
  /** Why the server sent nothing when they pressed Send. It stands beside Send until they change something or press it again. */
  refused?: string;
  /** They said that this customer agreed to be written to. */
  agreed?: boolean;
  /** Whether the customer asked for it, when that fits another message than this one. */
  how?: 'ASKED_US' | 'FIRST_MESSAGE';
}

/** A chat with somebody new that was not sent yet. Closing its window or reloading the page loses nothing. */
export interface NewChat {
  /** The number it comes from. */
  from: string | null;
  /** As typed. */
  to: string;
  /** Somebody chosen from the list. */
  person: KnownPerson | null;
  /** Of a number without a country code. Null until somebody chose it. */
  country: string | null;
  /** A phone number that looks wrong, and that they said is right. */
  sure?: string | null;
  /** A name that was typed before the phone number, and that nobody here has. */
  called: string;
  /** Whether they asked us to write, which decides about the message. */
  how: 'ASKED_US' | 'FIRST_MESSAGE' | 'OTHER' | null;
  /** The chosen message where there are several, by Meta account and `how`. */
  picks: Record<string, { id: string; name: string } | undefined>;
  /** What was typed into the blanks, by their name. */
  values: Record<string, string>;
  /** Own words, for a number that is linked with a QR code. */
  text: string;
  agreed: boolean;
  /** The last request, until it is known what became of it. Asking again with its id sends nothing twice. */
  attempt: { clientId: string; about: string } | null;
}

/** A message on its way to the server, or one that did not get there. */
export interface OutgoingMessage {
  clientId: string;
  conversationId: string;
  text: string;
  file?: File;
  /** The message it answers. */
  quote?: Quote;
  /** With WhatsApp's button that shares the customer's phone number. */
  asksForNumber?: boolean;
  approved?: SentApproved & Pick<ApprovedForm, 'afterId' | 'agreed'>;
  createdAt: string;
  /** Set when the request failed. Trying again with the same clientId is safe. */
  error?: string;
  /** The server will not accept it, so trying again is pointless. */
  refused?: boolean;
}

/** Something this person sent did not arrive. */
export interface SendFailure {
  key: string;
  conversationId: string;
  unconfirmed: boolean;
  isApproved?: boolean;
  reason?: string | null;
}

/** An agent is about to lose a chat for good, and confirms it first. */
export interface HandOver {
  conversation: Conversation;
  /** Null to release it, for someone who does not have its number. */
  to: { userId: string; name: string; /** Tells two people with one name apart. */ hint?: string } | null;
}

/** Choosing a day and time to come back to a chat. */
export interface Reminding {
  conversation: Conversation;
  /** Called before its row may leave the list. Returns where the keyboard goes then. */
  onSet?: () => HTMLElement | undefined;
}

interface InboxState {
  selectedConversationId: string | null;
  numberFilter: string | null;
  scope: ConversationScope;
  search: string;
  /** Unsent text by conversation id, so a draft can only be sent to the chat it was typed in. */
  drafts: Record<string, string>;
  noteDrafts: Record<string, string>;
  /** A chosen file that is not sent yet, by conversation id. */
  files: Record<string, File | undefined>;
  /** The message that the unsent text answers, by conversation id. */
  quotes: Record<string, Quote | undefined>;
  /** The text that asks a customer for their hidden number, by conversation id. */
  asks: Record<string, string | undefined>;
  /** Where somebody was writing when their chat was joined to this one, so that they can write on. */
  writingOn: { conversationId: string; mode: 'reply' | 'note'; start: number; end: number } | null;
  /** The open chat, while the one it was joined to takes long to load. What it says about the customer can be out of date. */
  joining: string | null;
  /** A chat that somebody was in when theirs was joined to it, and the first chat of that row. The page stays the same one, so no key press is lost. */
  continues: Record<string, string>;
  /** That text is on screen now. */
  isAsking: boolean;
  /** The approved message for a customer whose 24 hours are over, by conversation id. */
  approvedForms: Record<string, ApprovedForm | undefined>;
  /** What was filled into blanks, by conversation id and name: closing the form or changing the message loses nothing. */
  blankValues: Record<string, Record<string, string> | undefined>;
  /** Such a form is on screen now. */
  isFilling: boolean;
  /** The list of approved messages is open. A message that failed can open it too. */
  isChoosing: boolean;
  /** Messages that failed and were put back into the reply box, so that nobody gets them twice. By message id. */
  putBack: Record<string, { conversationId: string; isSent: boolean } | undefined>;
  newChat: NewChat | null;
  outbox: OutgoingMessage[];
  /** The latest one, for a warning when its chat is not on screen. */
  failure: SendFailure | null;
  handOver: HandOver | null;
  /** The chat this person is giving up right now, so losing it is no surprise. */
  leaving: string | null;
  /** Chats that were joined to another one, which this person cannot see. */
  joinedAway: string[];
  /** Choosing who gets this chat, in a team too large for a menu. */
  choosing: Conversation | null;
  reminding: Reminding | null;
  /** Who is writing a reply, by conversation id. */
  typing: Record<string, { userId: string; userName: string } | undefined>;
  /** The cursor is in the reply box, so on a phone the keyboard takes half of the screen. */
  isWriting: boolean;
  setSelected: (id: string | null) => void;
  setNumberFilter: (id: string | null) => void;
  setScope: (scope: ConversationScope) => void;
  setSearch: (search: string) => void;
  setDraft: (conversationId: string, text: string) => void;
  setNoteDraft: (conversationId: string, text: string) => void;
  setFile: (conversationId: string, file: File | undefined) => void;
  setQuote: (conversationId: string, quote: Quote | undefined) => void;
  setAsk: (conversationId: string, text: string | undefined) => void;
  setApprovedForm: (conversationId: string, form: ApprovedForm | undefined) => void;
  putOutgoing: (message: OutgoingMessage) => void;
  dropOutgoing: (clientId: string) => void;
  setTyping: (conversationId: string, who: { userId: string; userName: string } | undefined) => void;
  reset: () => void;
}

const initialState = {
  selectedConversationId: null,
  numberFilter: null,
  scope: 'all',
  search: '',
  drafts: {},
  noteDrafts: {},
  files: {},
  quotes: {},
  asks: {},
  writingOn: null,
  joining: null,
  continues: {},
  isAsking: false,
  approvedForms: {},
  blankValues: {},
  isFilling: false,
  isChoosing: false,
  putBack: {},
  newChat: null,
  outbox: [],
  failure: null,
  handOver: null,
  leaving: null,
  joinedAway: [],
  choosing: null,
  reminding: null,
  typing: {},
  isWriting: false,
} satisfies Partial<InboxState>;

export const useInboxStore = create<InboxState>((set) => ({
  ...initialState,
  setSelected: (id) => set({ selectedConversationId: id }),
  setNumberFilter: (id) => set({ numberFilter: id }),
  setScope: (scope) => set({ scope }),
  setSearch: (search) => set({ search }),
  setDraft: (id, text) => set((s) => ({ drafts: { ...s.drafts, [id]: text } })),
  setNoteDraft: (id, text) => set((s) => ({ noteDrafts: { ...s.noteDrafts, [id]: text } })),
  setFile: (id, file) => set((s) => ({ files: { ...s.files, [id]: file } })),
  setQuote: (id, quote) => set((s) => ({ quotes: { ...s.quotes, [id]: quote } })),
  setAsk: (id, text) => set((s) => ({ asks: { ...s.asks, [id]: text } })),
  setApprovedForm: (id, form) =>
    set((s) => ({
      approvedForms: { ...s.approvedForms, [id]: form },
      ...(form && { blankValues: { ...s.blankValues, [id]: { ...s.blankValues[id], ...form.values } } }),
    })),
  putOutgoing: (message) =>
    set((s) => ({
      outbox: s.outbox.some((m) => m.clientId === message.clientId)
        ? s.outbox.map((m) => (m.clientId === message.clientId ? message : m))
        : [...s.outbox, message],
    })),
  dropOutgoing: (clientId) =>
    set((s) =>
      s.outbox.some((m) => m.clientId === clientId)
        ? { outbox: s.outbox.filter((m) => m.clientId !== clientId) }
        : s,
    ),
  setTyping: (id, who) => set((s) => ({ typing: { ...s.typing, [id]: who } })),
  reset: () => set(initialState),
}));
