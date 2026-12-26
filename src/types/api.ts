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
  createdAt: string;
  assignedUserIds: string[];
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
  /** Since when the customer has been waiting for a reply. */
  waitingSince?: string | null;
  /**
   * False when WhatsApp would refuse a reply from here: the customer has not written to this connected
   * number in the last 24 hours. Only for numbers that are also on a phone. Team notes always work.
   */
  canReply: boolean;
  /** When that ends, unless the customer writes again. */
  canReplyUntil?: string | null;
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
