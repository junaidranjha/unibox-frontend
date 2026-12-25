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
  createdAt: string;
  assignedUserIds: string[];
}

/** Link state of an UNOFFICIAL (gateway) number, polled during QR onboarding. */
export interface ConnectionStatus {
  status: string; // gateway session status: qr_ready | authenticating | ready | ...
  connected: boolean;
  /** WRONG_PHONE: another phone than this number was linked, so it was not accepted. */
  problem?: 'WRONG_PHONE';
  qrCode?: string | null; // data-URL PNG to render while qr_ready
}

export interface Contact {
  id: string;
  waId: string;
  name?: string | null;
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

export interface Message {
  id: string;
  conversationId: string;
  direction: MessageDirection;
  type: string;
  text?: string | null;
  /** What to show when there is no text, e.g. "Missed voice call". Null for text messages. */
  label?: string | null;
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
  createdAt: string;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}
