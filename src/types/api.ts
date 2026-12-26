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
  /** Email them when customers wait. */
  email: boolean;
  quiet: 'NEVER' | 'DAYS';
  /** Counts while `quiet` is DAYS, and is kept meanwhile. */
  quietDays: QuietDay[];
}

export interface Alerts {
  /** Minutes: 15, 30 or 60. */
  emailAfter: number;
  numbers: NumberAlert[];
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
}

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
  createdAt: string;
  updatedAt: string;
}

export type ConversationScope = 'all' | 'needs-reply' | 'mine' | 'unassigned';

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
  /** The emoji this number put under it, on the phone. */
  ownReaction?: string | null;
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
  }>;
  /** The names of owners and admins, who can change them. */
  managers: string[];
}

/** With the live event `approved.updated`, for owners and admins: what became of one message. */
export interface ApprovedNews {
  id: string;
  name: string;
  was: ApprovedState;
  state: ApprovedState;
  isAdvertising: boolean;
}
