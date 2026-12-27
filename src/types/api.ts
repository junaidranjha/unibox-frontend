export type Role = 'OWNER' | 'ADMIN' | 'AGENT';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  organizationId: string;
  organizationName: string;
  role: Role;
  /** For an agent: may give their chats to a teammate. Owners and admins always can. */
  canHandOver: boolean;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  tokens: AuthTokens;
  user: SessionUser;
}

export interface Member {
  id: string; // membership id
  userId: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  role: Role;
  /** For an agent: may give their chats to a teammate. Owners and admins always can. */
  canHandOver: boolean;
  createdAt: string;
}

/** Yourself. Alerts only go to a confirmed address. */
export interface Me extends Member {
  emailConfirmedAt: string | null;
  /** When the newest link that still works was sent. */
  emailLinkSentAt: string | null;
}

/** One weekday somebody wants to be quiet. Times are "HH:MM" on their own clock. */
export interface QuietDay {
  /** 0 is Sunday. */
  day: number;
  all: boolean;
  /** For a whole day: when it ends on the next one. */
  until: string;
  /** Otherwise. A time before `from` is on the next day. */
  from: string;
  to: string;
}

/** What somebody chose for one number, for themselves only. */
export interface NumberAlert {
  whatsappNumberId: string;
  sound: boolean;
  popup: boolean;
  /** Email them when customers wait. */
  email: boolean;
  /** CLOSED: outside the working hours of the number. */
  quiet: 'NEVER' | 'DAYS' | 'CLOSED';
  /** Counts while `quiet` is DAYS, and is kept meanwhile. */
  quietDays: QuietDay[];
}

export interface Alerts {
  /** Minutes: 15, 30 or 60. */
  emailAfter: number;
  /** Pop-ups may show names and messages. */
  popupText: boolean;
  numbers: NumberAlert[];
}

/** Socket event `alert`, for this person only. */
export interface LiveAlert {
  kind: 'MESSAGE' | 'MENTION' | 'QUIET_OVER' | 'REMINDER';
  sound: boolean;
  popup: boolean;
  whatsappNumberIds: string[];
  /** Null after quiet hours. */
  conversationId: string | null;
  /** This and the words are null when they may not show. */
  contact: Contact | null;
  /** Who wrote the note. */
  byName: string | null;
  text: string | null;
  /** After quiet hours: how many wrote and still wait. */
  customers: number | null;
}

export interface Invite {
  id: string;
  email: string;
  role: Role;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  expiresAt: string;
  createdAt: string;
}

/** What an invite link is for, shown before joining. */
export interface InvitePreview {
  email: string;
  organizationName: string;
  invitedByName: string;
  /** They join with the password of their existing account. */
  hasAccount: boolean;
}

export interface CreatedInvite extends Invite {
  token: string;
  acceptUrl: string;
}

export type WhatsAppProvider = 'META' | 'THREESIXTYDIALOG' | 'UNOFFICIAL';

/** Stored with the number, so everyone in the team sees the same colour. */
export const NUMBER_COLORS = [
  'BLUE',
  'PURPLE',
  'ORANGE',
  'PINK',
  'CYAN',
  'BROWN',
  'INDIGO',
  'SLATE',
] as const;
export type NumberColor = (typeof NUMBER_COLORS)[number];

/** Why a number used next to the WhatsApp Business app is no longer linked. */
export type UnlinkReason =
  | 'HERE'
  | 'PHONE_APP'
  | 'PHONE_UNUSED'
  | 'LINK_UNUSED'
  | 'NUMBER_CHANGED'
  | 'PERSONAL_APP'
  | 'REREGISTERED'
  | 'META';
export type ImportState = 'WAITING' | 'REQUESTED' | 'RUNNING' | 'DONE' | 'DECLINED' | 'STALLED' | 'FAILED';

/** For a number that people also use in the WhatsApp Business app on a phone. */
export interface PhoneApp {
  /** Null while connected, and when connecting did not finish. */
  unlinkReason: UnlinkReason | null;
  /** Copying the older chats from the phone. */
  historyState: ImportState;
  /** 0 to 100, as Meta reports it. */
  progress: number;
  messages: number;
  /** Left out, mostly because Meta hides the customer's phone number. */
  skippedMessages: number;
  finishedAt: string | null;
  namesState: ImportState;
  /** Chats whose customer has a name in the phone's contact list. Others are not kept. */
  names: number;
}

export interface WhatsAppNumber {
  id: string;
  provider: WhatsAppProvider;
  phoneNumberId: string;
  wabaId: string | null;
  displayPhone: string;
  displayName: string;
  color: NumberColor;
  /** An admin's on/off switch. */
  isActive: boolean;
  /** Whether WhatsApp is linked right now. Sending needs both. */
  isConnected: boolean;
  /**
   * For a number with typed-in Meta details: whether its messages come here, or what is in the way.
   * NOT_SUBSCRIBED: Meta was not asked for them yet. Null when that is not known, and for other numbers.
   */
  metaLink?: 'RECEIVING' | 'NOT_SUBSCRIBED' | MetaProblem | null;
  phoneApp: PhoneApp | null;
  /** When the newest message of a customer arrived. */
  lastInboundAt: string | null;
  createdAt: string;
  assignedUserIds: string[];
  /** Only in the list of numbers. */
  outage?: NumberOutage | null;
  /** Only in the list of numbers. */
  gap?: NumberGap | null;
  /** Only in the list of numbers. */
  quiet?: QuietNumber | null;
  /** Only in the list of numbers. */
  test?: NumberTest | null;
  /** Only in the list of numbers. Null: nobody ever set any. Missing from a backend from before they existed. */
  hours?: NumberHours | null;
  /** For a number linked with a QR code: somebody accepted that WhatsApp may block it. Missing from a backend from before we asked. */
  qrRiskAccepted?: boolean;
}

/** What a new person has done already. Null state: joined before there were first steps. */
export interface MyFirstSteps {
  state: 'OPEN' | 'HIDDEN' | 'DONE' | null;
  /** Only while they are open or hidden. */
  steps: {
    hasReplied: boolean;
    /** They changed how they are told about messages. */
    hasChosenAlerts: boolean;
    /** Everybody else in the workspace. */
    others: number;
    /** Their name, if it is only one. */
    otherName: string | null;
    /** Invites that somebody can still accept. */
    invited: number;
    worksAlone: boolean;
    /** Null for agents, and while there are no approved messages in this app. */
    approved: 'NONE' | 'SENT' | 'READY' | 'REFUSED' | null;
  } | null;
}

/** The 1,000 replies a month that Meta gives each official number. A number that is not in the list has no such limit. */
export interface FreeReplies {
  numberId: string;
  /** OUT: used up, and nobody knows whether Meta can charge. REFUSED: Meta did not deliver a reply. PAID: Meta charges now. */
  state: 'FINE' | 'LOW' | 'ENDING' | 'OUT' | 'REFUSED' | 'PAID' | 'UNKNOWN';
  used: number;
  /** On the clock of the account at Meta, like "2026-12". */
  month: string;
  /** When they start again. */
  endsAt: string;
  /** Not counted before that, so there may be fewer left. */
  countedFrom: string | null;
  hasPayment: boolean;
  /** This person closed the notice about it. */
  isHidden: boolean;
  /** Somebody asked the owners and admins, in the last hour. */
  askedAt: string | null;
  askedById: string | null;
  askedByName: string | null;
}

/** One weekday. Times are "HH:MM" on the number's own clock; one that is not after the time before it is on the next day. */
export interface OpenDay {
  /** 0 is Sunday. */
  day: number;
  open: boolean;
  from: string;
  to: string;
  /** Open again after a break. */
  from2: string | null;
  to2: string | null;
}

/** First and last day, like "2026-12-25". */
export interface DaysOff {
  name: string;
  from: string;
  to: string;
}

/** When customers can expect an answer, and what we send by ourselves. */
export interface NumberHours {
  /** Off: the number counts as always open. */
  isOn: boolean;
  timeZone: string;
  /** All seven days. */
  week: OpenDay[];
  daysOff: DaysOff[];
  welcome: AutoMessage;
  away: AutoMessage;
  /** Saving over another version than the one that was read is refused. 0: there were none yet. */
  version: number;
}

export interface AutoMessage {
  isOn: boolean;
  text: string;
}

/** What nobody typed. PHONE is a guess: the WhatsApp Business app answered within seconds. */
export type Automatic = 'WELCOME' | 'AWAY' | 'PHONE';

/**
 * ACCESS: Meta does not accept the access token, so nobody can send, but messages still arrive. BLOCKED:
 * WhatsApp does not let it send, messages still arrive. TEST: connected, but a test message did not arrive.
 * UNPROVEN: connected again after such a test, and no message has arrived yet.
 */
export type OutageCause = Exclude<UnlinkReason, 'HERE'> | 'ACCESS' | 'QR' | 'BLOCKED' | 'TEST' | 'UNPROVEN';

/**
 * A number that stopped working by itself. Not one that was disconnected here or never got connected. With
 * some causes it is connected all the same.
 */
export interface NumberOutage {
  id: string;
  cause: OutageCause;
  since: string;
  /** BLOCKED: when it ends, if WhatsApp said so. */
  until: string | null;
  /** TEST and UNPROVEN: the last test that did not arrive. */
  test: { sentAt: string; byId: string | null; byName: string | null } | null;
  /** When somebody last asked the owners and admins to look at it. */
  askedAt: string | null;
  askedById: string | null;
  askedByName: string | null;
  /** False for an hour after somebody asked. */
  canAsk: boolean;
  /** This person closed the notice about it. */
  isHidden: boolean;
  /**
   * Owners and admins who got an email about it, or get one at that time if the number is not back by then.
   * Null when nobody does, and when we cannot be sure.
   */
  email: { at: string; isSent: boolean; userIds: string[] } | null;
}

/**
 * What came back of the messages from when a number did not work. ALL: everything the phone has. PART: what
 * we could get. NOT_SHARED: Meta says the chats were not shared. NOTHING: nothing came, or it stopped halfway.
 */
export type OutageResult = 'FETCHING' | 'ALL' | 'PART' | 'NOT_SHARED' | 'NOTHING';

/** The last time a number did not work. Until somebody checked its phone, for seven days at most. */
export interface NumberGap {
  id: string;
  /** Why it had stopped. */
  cause: OutageCause;
  /** Messages may be missing from here on. */
  from: string;
  to: string;
  result: OutageResult;
  /** Customers in this person's chats who wrote in that time, as far as we know. */
  wrote: number;
  /** Those of them who still wait for an answer. */
  waiting: number;
  /** The owner or admin who looks on the phone. Null when nobody does, or it is on no phone. */
  checkerId: string | null;
  checkerName: string | null;
  isHidden: boolean;
}

/** Connected, but nothing arrives at a time when customers usually write. Only a suspicion. */
export interface QuietNumber {
  /** The last message that arrived. */
  since: string;
  /** This person closed the notice about it, not long ago. */
  isHidden: boolean;
}

export type TestNotice = 'LATE' | 'ARRIVED';

/** A test message of the last 24 hours: this person's when it still matters to them, or the last of anybody. */
export interface NumberTest {
  id: string;
  /** When they said that they had sent it. */
  sentAt: string;
  /** After that we ask about the ticks. */
  waitUntil: string;
  byId: string | null;
  byName: string | null;
  answer: 'TWO_TICKS' | 'ONE_TICK' | null;
  arrivedAt: string | null;
  /** With its arrival the number receives again: a test before had failed. */
  isAgain: boolean;
  /** Notices about it that this person closed. */
  hidden: TestNotice[];
}

/** The same, for one chat. */
export interface ChatGap extends Pick<NumberGap, 'id' | 'from' | 'to' | 'result'> {
  checkedAt: string | null;
  checkedByName: string | null;
}

/**
 * Why a number with typed-in Meta details gets no messages. TOKEN_REFUSED: Meta does not accept the access
 * token, so nobody can send either. META_REFUSED: Meta does not let us have them.
 * OTHER_APP: the token was made for another Meta app, which gets them. UNCONFIRMED: only a first message
 * can show that it works.
 */
export type MetaProblem = 'TOKEN_REFUSED' | 'META_REFUSED' | 'OTHER_APP' | 'UNCONFIRMED';

/** Link state of an UNOFFICIAL (gateway) number, polled during QR onboarding. Also the answer to a reconnect. */
export interface ConnectionStatus {
  status: string; // qr_ready | authenticating | ready | ..., or signup_required for a number on the phone app
  connected: boolean;
  /** WRONG_PHONE: another phone than this number was linked, so it was not accepted. */
  problem?: 'WRONG_PHONE' | MetaProblem;
  qrCode?: string | null; // data-URL PNG to render while qr_ready
}

export interface Contact {
  id: string;
  waId: string;
  /** Set by the team. */
  name?: string | null;
  /** Saved in the contact list of the phone behind this number. */
  phoneBookName?: string | null;
  /** Chosen by the customer. */
  profileName?: string | null;
  /** Chosen by the customer in WhatsApp, without the @. A backend from before leaves it out, like the next ones. */
  username?: string | null;
  /** For a customer who hides their phone number. Then `waId` is empty. */
  hidden?: {
    /** The end of WhatsApp's id, for a customer without any name. */
    tail: string;
    /** When somebody asked for the number. */
    askedAt?: string | null;
    /** Sharing it changes nothing now: this chat waits to be joined with their other one. */
    waits?: boolean;
  } | null;
  /** They hid it, somebody asked for it, and we have it now. */
  numberShared?: boolean;
}

export interface ConversationAssignmentInfo {
  userId: string;
  userName: string;
  assignedAt: string;
  /** Who gave it to them. Missing when they took it themselves, or it was automatic. */
  givenById?: string | null;
  givenByName?: string | null;
  /** Given to them, and they have not opened it since. */
  isNew?: boolean;
}

export type ConversationStatus = 'OPEN' | 'RESOLVED' | 'SNOOZED';

export interface Label {
  id: string;
  name: string;
}

export interface LastMessage {
  id: string;
  direction: MessageDirection;
  status: MessageStatus;
  /** FAILED, but it may have reached the customer. */
  unconfirmed: boolean;
  sentByUserId?: string | null;
  senderName?: string | null;
  automatic?: Automatic | null;
}

export interface LastNote {
  text: string;
  authorId: string;
  authorName: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  whatsappNumberId: string;
  status: ConversationStatus;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
  lastMessage?: LastMessage | null;
  /** Changes when something new happened to the chat, see ChatEvent. */
  lastEventId?: string | null;
  /** Only present when it is newer than the last message. */
  lastNote?: LastNote | null;
  unreadCount: number;
  /**
   * Somebody marked the chat as unread. Only they clear it by opening the chat; any answer does too. Without
   * a `userId` they can no longer see the chat, and anybody clears it.
   */
  unreadMark?: { userId?: string | null; userName?: string | null } | null;
  /** Since when the customer has been waiting for a reply. */
  waitingSince?: string | null;
  /**
   * False when WhatsApp would refuse a reply from here: the customer has not written to this connected
   * number in the last 24 hours. QR numbers have no such limit. Team notes always work.
   */
  canReply: boolean;
  /** When that ends, unless the customer writes again. */
  canReplyUntil?: string | null;
  /**
   * Why `canReply` is false. TOO_LATE: more than 24 hours since they last wrote. NOT_YET: they have not
   * written since the number was connected. NOT_SINCE: not since it was connected again (only on numbers
   * that are also on a phone).
   * REFUSED: WhatsApp refused a reply although they wrote in time.
   */
  replyBlock?: 'TOO_LATE' | 'NOT_YET' | 'NOT_SINCE' | 'REFUSED' | null;
  labels: Label[];
  /** Search only: the newest message text that matched. */
  matchedText?: string;
  contact: Contact;
  assignment?: ConversationAssignmentInfo | null;
  reminder?: Reminder | null;
  createdAt: string;
  updatedAt: string;
}

/** Whoever has the chat asked to come back to it. */
export interface Reminder {
  userId: string;
  userName: string;
  at: string;
  setAt: string;
  /** Its time came, and they have not opened the chat since. */
  returnedAt?: string | null;
}

/** `reminders`: chats that come back later. The other lists and counts leave those out. */
export type ConversationScope = 'all' | 'needs-reply' | 'mine' | 'unassigned' | 'reminders';

export interface ConversationCounts {
  /** Unread chats by number id. */
  unreadByNumber: Record<string, number>;
  unread: number;
  needsReply: number;
  /** Chats given to you that you have not opened since, by number id. */
  givenByNumber: Record<string, number>;
  /** Chats that are unread, given to you and not opened, or both. */
  attention: number;
  /** Chats with a team note that mentions you and that you have not opened since. */
  mentions: string[];
  /** Chats with a reminder that is still to come, by number id. */
  remindersByNumber: Record<string, number>;
}

/** Something that happened to a chat besides messages. A newer backend can have more kinds. */
export interface ChatEvent {
  id: string;
  /** REMINDER_DUE: its time came. REMINDER_EARLY: the customer wrote before. REMINDER_REMOVED: somebody else removed it. */
  kind:
    | 'NUMBER_HIDDEN'
    | 'NUMBER_CHANGED'
    | 'SECOND_CHAT'
    | 'JOIN_LATER'
    | 'JOINED'
    | 'REMINDER_DUE'
    | 'REMINDER_EARLY'
    | 'REMINDER_REMOVED'
    | (string & {});
  at: string;
  /** Only about a reminder. */
  reminder?: {
    /** Who had set it, and when. Null when their account is gone. */
    userId: string | null;
    userName: string | null;
    askedAt: string | null;
    /** Who removed it. */
    byUserId: string | null;
    byUserName: string | null;
  };
}

/** A team note. Customers never see these. */
export interface Note {
  id: string;
  conversationId: string;
  text: string;
  authorId: string;
  authorName: string;
  mentionedUserIds: string[];
  createdAt: string;
}

export interface Mentionable {
  userId: string;
  name: string;
}

export interface SavedReply {
  id: string;
  title: string;
  text: string;
  canEdit: boolean;
}

export type MessageDirection = 'INBOUND' | 'OUTBOUND';
export type MessageStatus = 'PENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

/** What customers share is only checked for its form, so show it as text and never follow it by itself. */
export interface SharedLocation {
  latitude: number;
  longitude: number;
  name: string | null;
  address: string | null;
}

export interface SharedContact {
  /** Null when, for example, a customer shared their own number. */
  name: string | null;
  phones: string[];
  /** contact_request: after a button asked the customer for their own number. A backend from before leaves it out. */
  origin?: 'contact_request' | 'other' | null;
}

/** A message that another one answers. */
export interface QuotedMessage {
  id: string;
  direction: MessageDirection;
  type: string;
  text?: string | null;
  label?: string | null;
  mediaUrl?: string | null;
  sentByUserId?: string | null;
  senderName?: string | null;
  automatic?: Automatic | null;
  createdAt: string;
}

/** The message is null when it was deleted, or never reached us. */
export interface Quote {
  message: QuotedMessage | null;
}

export interface ReactionBy {
  /** Null when their account was deleted. */
  userId: string | null;
  name: string | null;
}

export interface Message {
  id: string;
  conversationId: string;
  direction: MessageDirection;
  type: string;
  text?: string | null;
  /** What to show when there is no text, e.g. "Missed voice call". Null for text messages. */
  label?: string | null;
  /** Its writer deleted it in WhatsApp. A backend from before it was added leaves it out, like the next ones. */
  deleted?: boolean;
  location?: SharedLocation | null;
  /** Contact cards. */
  contacts?: SharedContact[];
  /** The emoji the customer put under this message. */
  customerReaction?: string | null;
  /** The emoji this number put under it, from here or on the phone. */
  ownReaction?: string | null;
  /** Who did. Null when it was on the phone. A backend from before leaves it out, like the next one. */
  ownReactionBy?: ReactionBy | null;
  /** The message this one answers. */
  quote?: Quote | null;
  /** Ours, with WhatsApp's button that shares the customer's phone number. */
  asksForNumber?: boolean;
  /** Ours, from the approved messages. */
  approved?: SentApproved;
  /** Only in the answer to sending: how many messages after the quoted one nobody has answered. */
  stillWaiting?: number;
  mediaUrl?: string | null;
  fileName?: string | null;
  status: MessageStatus;
  /** Why it failed, in plain words. */
  errorMessage?: string | null;
  /** FAILED, but it may have reached the customer. */
  unconfirmed: boolean;
  /** True when sending again cannot create a duplicate. */
  canRetry: boolean;
  /** Made up by the client that sent it; see lib/outbox.ts. */
  clientId?: string | null;
  sentByUserId?: string | null;
  /** Null when it was sent outside ingeniousTrio, for example from the phone. */
  senderName?: string | null;
  automatic?: Automatic | null;
  /** When its writer last changed the text in WhatsApp. */
  editedAt?: string | null;
  createdAt: string;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

/** What an approved message is now, worked out by the server from what Meta said. */
export type ApprovedState =
  | 'draft' // not sent yet
  | 'sending' // Meta has not confirmed that it has it
  | 'waiting'
  | 'refused'
  | 'decide' // approved, but as advertising: an owner or admin has to allow that
  | 'ready'
  | 'turns' // ready, and will count as advertising soon
  | 'ends' // ready, and Meta will soon refuse it
  | 'paused'
  | 'off'
  | 'archived'
  | 'gone'; // no longer at Meta

export interface DoneBy {
  at: string;
  /** Null when their account was deleted. */
  userId: string | null;
  name: string | null;
}

/** A message for customers who wrote more than 24 hours ago, or never. Meta approves each one first. */
export interface ApprovedMessage {
  id: string;
  name: string;
  /** With blanks such as [First name]. */
  text: string;
  language: string;
  /** For each blank, by its name. */
  examples: Record<string, string>;
  /** Only the ones we prepared, and their copies. FIRST_MESSAGE is always sent to Meta as advertising. */
  purpose: 'ASKED_US' | 'FIRST_MESSAGE' | 'ASK_NUMBER' | null;
  state: ApprovedState;
  /** Meta charges more for it now. */
  isAdvertising: boolean;
  // The rest is only filled for owners and admins.
  sentAt: string | null;
  /** When the announced change of its category happens. Null when Meta did not say. */
  changesAt: string | null;
  pausedUntil: string | null;
  /** 1 or 2 as Meta counted, 0 when it did not say. */
  pauses: number;
  refusal: { reason: string | null; advice: string | null } | null;
  /** Who allowed it although it is advertising. */
  allowed: DoneBy | null;
  /** Meta still takes a request to look again. `until` is null when it did not say when the change comes. */
  newCheck: { until: string | null } | null;
  /** Who opened Meta's page to ask for that. Nobody can know whether they did. */
  opened: DoneBy | null;
}

export interface ApprovedMessages {
  /** One for each Meta account. All its numbers share the messages. */
  accounts: Array<{
    wabaId: string;
    messages: ApprovedMessage[];
    /** Meta could not be asked for two days: since when. */
    unknownSince: string | null;
    /** Meta says that messages were sent as the wrong, cheaper kind. Only for owners and admins, like the limit. */
    warning: { kind: 'WARNED' | 'LIMITED' | 'SUSPENDED'; at: string; until: string | null } | null;
    /** People that all numbers of the Meta business may write to first in 24 hours. `used` is the least it can be. */
    limit: { perDay: number; used: number } | null;
  }>;
  /** The names of owners and admins, who can change them. */
  managers: string[];
}

/** An approved message, as it was sent. */
export interface SentApproved {
  id: string;
  /** What was put into each blank, by its name. */
  values: Record<string, string>;
  /** What the person who sent it was told. */
  isAdvertising: boolean;
}

/** One that can be sent to a customer. */
export interface UsableMessage extends Pick<ApprovedMessage, 'id' | 'name' | 'text' | 'examples' | 'purpose' | 'isAdvertising'> {
  /** It becomes advertising soon. */
  turns: boolean;
  /** When it does, or when Meta stops taking it. */
  changesAt: string | null;
  /** Why this customer cannot get it: no advertising in the United States, or some was held back today. */
  block: 'US' | 'TOO_SOON' | null;
}

/** What can be sent in one chat once the 24 hours are over. */
export interface ApprovedForChat {
  messages: UsableMessage[];
  /** The names of those that WhatsApp is reading. */
  waiting: string[];
  /** How many count as advertising and wait for an owner or admin to allow that. An older server does not say. */
  undecided?: number;
  /** They never wrote here, so whoever writes first says that they agreed. Once, for this number. */
  needsPermission?: boolean;
  /** This number has some, ready or not. */
  hasAny: boolean;
  /** WhatsApp's limit for writing first is reached for today. */
  limitReached: boolean;
  /** This person was told what approved messages are. */
  isKnown: boolean;
  /** An approved message of the last 24 hours that the customer has not answered. */
  sentAt: string | null;
  /** Which one, to be named when the next one is sent. */
  sentId: string | null;
}

/** An approved message for somebody new, or why it cannot be sent yet. */
export interface FirstChoice extends Pick<ApprovedMessage, 'id' | 'name' | 'purpose' | 'state' | 'isAdvertising' | 'examples' | 'pausedUntil'> {
  /** Empty until it can be sent. */
  text: string;
  turns: boolean;
  changesAt: string | null;
}

export interface NewChatOptions {
  /** This person was told what approved messages are. */
  isKnown: boolean;
  /** The official numbers that this person works on. */
  numbers: { whatsappNumberId: string; /** WhatsApp lets nobody write to somebody new from it today. */ limitReached: boolean; messages: FirstChoice[] }[];
}

export interface OtherChat {
  conversationId: string;
  whatsappNumberId: string;
}

/** Somebody from the chats that this person can see. */
export interface KnownPerson {
  contact: Contact;
  chats: OtherChat[];
}

/** Whether there is a chat with somebody already. About chats of others it says only that there is one. */
export interface LookUp {
  /** TEAMMATE: one on this number that this person cannot see. HIDDEN: this number cannot reach them. OWN: a number of this workspace. */
  kind: 'NEW' | 'OPEN' | 'TEAMMATE' | 'HIDDEN' | 'OWN';
  /** Theirs that this person can open, the newest first. */
  chats: OtherChat[];
  /** With NEW: a teammate has one on another number. */
  isElsewhere: boolean;
  ownNumberId: string | null;
  contact: Contact | null;
  isInUnitedStates: boolean;
}

/** Who last said that this customer agreed to be written to. */
export interface Permission {
  at: string;
  userId: string | null;
  name: string | null;
  /** The number it was said for. Null when that was removed. */
  whatsappNumberId: string | null;
}

/** With the live event `approved.updated`, for owners and admins: what became of one message. */
export interface ApprovedNews {
  id: string;
  name: string;
  was: ApprovedState;
  state: ApprovedState;
  isAdvertising: boolean;
}
