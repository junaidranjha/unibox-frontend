import { api } from './client';
import type {
  FreeReplies,
  Alerts,
  ApprovedForChat,
  ApprovedMessage,
  ApprovedMessages,
  AuthResponse,
  ChatEvent,
  ChatGap,
  ConnectionStatus,
  Conversation,
  ConversationCounts,
  ConversationScope,
  ConversationStatus,
  CreatedInvite,
  Invite,
  InvitePreview,
  KnownPerson,
  Label,
  LookUp,
  Me,
  Member,
  Mentionable,
  Message,
  MyFirstSteps,
  NewChatOptions,
  Note,
  NumberAlert,
  NumberColor,
  NumberHours,
  OutageCause,
  OutageResult,
  Paginated,
  Permission,
  Role,
  SavedReply,
  TestNotice,
  WhatsAppNumber,
} from '@/types/api';

export interface PublicConfig {
  defaultProvider: 'meta' | '360dialog';
  embeddedSignup: {
    enabled: boolean;
    metaAppId: string;
    graphApiVersion: string;
  };
  /** Adding a number with IDs and a token from Meta. Missing from a backend that always allows it. */
  metaDetails?: {
    enabled: boolean;
  };
  /** Numbers that stay in the WhatsApp Business app on the phone. */
  coexistence: {
    enabled: boolean;
  };
  /** Missing from a backend from before they existed. */
  approvedMessages?: {
    enabled: boolean;
  };
  /** Welcome and away messages. Missing from a backend from before they existed. */
  autoMessages?: {
    enabled: boolean;
  };
  /** Answering one message, and reacting. Missing from a backend from before they existed. */
  replyTools?: {
    enabled: boolean;
  };
  /** Customers who hide their phone number. Missing from a backend from before they existed. */
  hiddenNumbers?: {
    enabled: boolean;
  };
  threeSixtyDialog: {
    enabled: boolean;
  };
  unofficial: {
    enabled: boolean;
  };
  passwordReset: {
    enabled: boolean;
  };
  /** Emails about customers who wait and numbers that stopped working. Missing from a backend that has none. */
  alertEmails?: {
    enabled: boolean;
  };
  /** Creating a workspace. Missing from a backend from before it could be closed. */
  publicSignup?: {
    enabled: boolean;
    /** Where to ask for early access while it is closed. */
    earlyAccessUrl: string | null;
  };
}

/** Connecting waits for WhatsApp, and files take long on a slow line. */
const SLOW = { timeout: 90_000 };
const UPLOAD = { timeout: 5 * 60_000 };
/** A large workspace has a lot to delete. */
const DELETE = { timeout: 3 * 60_000 };

export const configApi = {
  get: () => api.get<PublicConfig>('/config').then((r) => r.data),
};

export const authApi = {
  signup: (body: { email: string; password: string; name: string; organizationName?: string }) =>
    api.post<AuthResponse>('/auth/signup', body).then((r) => r.data),
  login: (body: { email: string; password: string }) =>
    api.post<AuthResponse>('/auth/login', body).then((r) => r.data),
  previewInvite: (token: string) =>
    api.post<InvitePreview>('/auth/invite-preview', { token }).then((r) => r.data),
  acceptInvite: (body: { token: string; password: string; name: string }) =>
    api.post<AuthResponse>('/auth/accept-invite', body).then((r) => r.data),
  forgotPassword: (email: string) =>
    api.post<void>('/auth/forgot-password', { email }).then((r) => r.data),
  previewReset: (token: string) =>
    api.post<{ email: string }>('/auth/reset-preview', { token }).then((r) => r.data),
  previewEmail: (token: string) =>
    api.post<{ email: string; isConfirmed: boolean }>('/auth/confirm-email/preview', { token }).then((r) => r.data),
  confirmEmail: (token: string) =>
    api.post<{ email: string }>('/auth/confirm-email', { token }).then((r) => r.data),
  resetPassword: (body: { token: string; password: string }) =>
    api.post<void>('/auth/reset-password', body).then((r) => r.data),
  /** Takes the token because the local session is already cleared when this is sent. */
  logout: (accessToken: string) =>
    api
      .post<void>('/auth/logout', undefined, { headers: { Authorization: `Bearer ${accessToken}` } })
      .then((r) => r.data),
};

export const meApi = {
  me: () => api.get<Me>('/me').then((r) => r.data),
  /** Somebody really clicked or typed. */
  active: (timeZone: string) => api.post<void>('/me/activity', { timeZone }).then((r) => r.data),
  /** Waits for the mail server. */
  sendEmailLink: () => api.post<void>('/me/confirm-email', undefined, SLOW).then((r) => r.data),
  delete: (password: string) => api.post<void>('/me/delete', { password }, DELETE).then((r) => r.data),
};

/** Your own alerts. */
export const alertsApi = {
  get: () => api.get<Alerts>('/me/alerts').then((r) => r.data),
  update: (body: { emailAfter?: number; popupText?: boolean }) => api.patch<void>('/me/alerts', body).then((r) => r.data),
  saveNumbers: (numbers: NumberAlert[]) => api.put<void>('/me/alerts/numbers', { numbers }).then((r) => r.data),
};

export const firstStepsApi = {
  get: () => api.get<MyFirstSteps>('/me/first-steps').then((r) => r.data),
  update: (state: 'OPEN' | 'HIDDEN' | 'DONE') => api.patch<void>('/me/first-steps', { state }).then((r) => r.data),
  /** For the whole workspace. */
  setWorksAlone: (worksAlone: boolean) =>
    api.put<void>('/me/first-steps/works-alone', { worksAlone }).then((r) => r.data),
};

export const workspaceApi = {
  delete: (password: string) =>
    api.post<void>('/organization/delete', { password }, DELETE).then((r) => r.data),
};

export const membersApi = {
  list: () => api.get<Member[]>('/members').then((r) => r.data),
  updateRole: (membershipId: string, role: Role) =>
    api.patch<Member>(`/members/${membershipId}/role`, { role }).then((r) => r.data),
  updatePermissions: (membershipId: string, body: { canHandOver: boolean }) =>
    api.patch<Member>(`/members/${membershipId}/permissions`, body).then((r) => r.data),
  remove: (membershipId: string) => api.delete<void>(`/members/${membershipId}`).then((r) => r.data),
};

export const invitesApi = {
  list: () => api.get<Invite[]>('/invites').then((r) => r.data),
  create: (body: { email: string; role: Role }) =>
    api.post<CreatedInvite>('/invites', body).then((r) => r.data),
  revoke: (id: string) => api.delete<void>(`/invites/${id}`).then((r) => r.data),
};

export const numbersApi = {
  list: () => api.get<WhatsAppNumber[]>('/whatsapp-numbers').then((r) => r.data),
  create: (body: {
    phoneNumberId: string;
    wabaId: string;
    displayPhone: string;
    displayName: string;
    accessToken: string;
  }) => api.post<WhatsAppNumber>('/whatsapp-numbers', body).then((r) => r.data),
  update: (id: string, body: Partial<{ displayName: string; accessToken: string; isActive: boolean; color: NumberColor }>) =>
    api.patch<WhatsAppNumber>(`/whatsapp-numbers/${id}`, body).then((r) => r.data),
  saveHours: (id: string, hours: NumberHours) =>
    api.put<void>(`/whatsapp-numbers/${id}/hours`, hours).then((r) => r.data),
  remove: (id: string) => api.delete<void>(`/whatsapp-numbers/${id}`).then((r) => r.data),
  assignUsers: (id: string, userIds: string[]) =>
    api.put<WhatsAppNumber>(`/whatsapp-numbers/${id}/assignments`, { userIds }).then((r) => r.data),
  embeddedSignup: (body: { code: string; wabaId: string; phoneNumberId: string }) =>
    api.post<WhatsAppNumber>('/whatsapp-numbers/embedded-signup', body, SLOW).then((r) => r.data),
  /** A number that stays in the WhatsApp Business app. Also connects such a number again. */
  connectPhoneApp: (body: { code: string; wabaId: string; phoneNumberId?: string }) =>
    api.post<WhatsAppNumber>('/whatsapp-numbers/phone-app/connect', body, SLOW).then((r) => r.data),
  threeSixtyOnboardingUrl: (redirectUrl: string) =>
    api
      .get<{ url: string }>('/whatsapp-numbers/360dialog/onboarding-url', { params: { redirectUrl } })
      .then((r) => r.data),
  threeSixtyConnect: (channelId: string) =>
    api.post<WhatsAppNumber>('/whatsapp-numbers/360dialog/connect', { channelId }, SLOW).then((r) => r.data),
  // Unofficial (self-hosted gateway) QR / pairing-code onboarding.
  connectUnofficial: (body: {
    displayName: string;
    displayPhone: string;
    engine?: 'BAILEYS' | 'WWEBJS';
    /** The person read that WhatsApp may block the number, and accepts it. */
    acceptsRisk: true;
  }) => api.post<WhatsAppNumber>('/whatsapp-numbers/unofficial/connect', body, SLOW).then((r) => r.data),
  connectionStatus: (id: string) =>
    api.get<ConnectionStatus>(`/whatsapp-numbers/${id}/connection`).then((r) => r.data),
  /**
   * Link an existing number again. It keeps its chats. Then poll connectionStatus. One with a QR code needs
   * `acceptsRisk` once, see `qrRiskAccepted`.
   */
  reconnect: (id: string, acceptsRisk?: true) =>
    api.post<ConnectionStatus>(`/whatsapp-numbers/${id}/reconnect`, acceptsRisk && { acceptsRisk }, SLOW).then((r) => r.data),
  requestPairingCode: (id: string, phoneNumber: string) =>
    api
      .post<{ pairingCode: string; status: string }>(`/whatsapp-numbers/${id}/pairing-code`, { phoneNumber })
      .then((r) => r.data),
  disconnect: (id: string) =>
    api.post<WhatsAppNumber>(`/whatsapp-numbers/${id}/disconnect`, undefined, SLOW).then((r) => r.data),
  syncHistory: (id: string) =>
    api.post<{ started: true }>(`/whatsapp-numbers/${id}/sync-history`).then((r) => r.data),
  /** Close the notice about a number, only for this person. `state` is the cause or result it showed. */
  hideNotice: (id: string, body: { outageId: string; state: OutageCause | OutageResult }) =>
    api.post<void>(`/whatsapp-numbers/${id}/outage/hide`, body).then((r) => r.data),
  askToLook: (id: string) => api.post<void>(`/whatsapp-numbers/${id}/outage/ask`).then((r) => r.data),
  /** Say who looks on the phone for customers who still wait. */
  setChecker: (id: string, body: { outageId: string; userId: string }) =>
    api.post<void>(`/whatsapp-numbers/${id}/outage/checker`, body).then((r) => r.data),
  setChecked: (id: string, outageId: string) =>
    api.post<void>(`/whatsapp-numbers/${id}/outage/checked`, { outageId }).then((r) => r.data),
  /** Ask Meta now whether a blocked number can send again. The list of numbers has the answer. */
  checkAgain: (id: string) =>
    api.post<void>(`/whatsapp-numbers/${id}/outage/check`, undefined, SLOW).then((r) => r.data),
  hideQuiet: (id: string, since: string) =>
    api.post<void>(`/whatsapp-numbers/${id}/quiet/hide`, { since }).then((r) => r.data),
  /** "I have sent it": a message from another phone, to see whether it arrives. */
  startTest: (id: string) => api.post<void>(`/whatsapp-numbers/${id}/test`).then((r) => r.data),
  answerTest: (id: string, testId: string, ticks: 'TWO_TICKS' | 'ONE_TICK') =>
    api.post<void>(`/whatsapp-numbers/${id}/test/answer`, { testId, ticks }).then((r) => r.data),
  undoTest: (id: string, testId: string) =>
    api.post<void>(`/whatsapp-numbers/${id}/test/undo`, { testId }).then((r) => r.data),
  hideTest: (id: string, testId: string, notice: TestNotice) =>
    api.post<void>(`/whatsapp-numbers/${id}/test/hide`, { testId, notice }).then((r) => r.data),
  freeReplies: () => api.get<FreeReplies[]>('/whatsapp-numbers/free-replies').then((r) => r.data),
  /** Meta has a payment method, somebody says. */
  sayPaid: (id: string) => api.post<void>(`/whatsapp-numbers/${id}/free-replies/paid`).then((r) => r.data),
  askAboutFree: (id: string) => api.post<void>(`/whatsapp-numbers/${id}/free-replies/ask`).then((r) => r.data),
  hideFree: (id: string, state: FreeReplies['state']) =>
    api.post<void>(`/whatsapp-numbers/${id}/free-replies/hide`, { state }).then((r) => r.data),
};

export const conversationsApi = {
  list: (params: {
    q?: string;
    whatsappNumberId?: string;
    scope?: ConversationScope;
    page?: number;
    limit?: number;
  }) => api.get<Paginated<Conversation>>('/conversations', { params }).then((r) => r.data),
  counts: () => api.get<ConversationCounts>('/conversations/counts').then((r) => r.data),
  get: (id: string) => api.get<Conversation>(`/conversations/${id}`).then((r) => r.data),
  /** The same customer's chats on your other numbers. */
  related: (id: string) =>
    api.get<Conversation[]>(`/conversations/${id}/related`).then((r) => r.data),
  listMessages: (id: string, params?: { limit?: number; before?: string; from?: string }) =>
    api.get<Message[]>(`/conversations/${id}/messages`, { params }).then((r) => r.data),
  /** Repeating a request with the same clientId never sends a second message. */
  send: (id: string, body: { text: string; clientId: string; replyTo?: string; asksForNumber?: boolean }) =>
    api.post<Message>(`/conversations/${id}/messages`, body, SLOW).then((r) => r.data),
  /** What can be sent once the 24 hours are over. */
  approved: (id: string) => api.get<ApprovedForChat>(`/conversations/${id}/messages/approved`).then((r) => r.data),
  /** Meta charges for it. It goes out only if it is still what the person saw. */
  sendApproved: (
    id: string,
    body: { approvedMessageId: string; values: Record<string, string>; text: string; isAdvertising: boolean; clientId: string; afterId: string | null; agreed?: boolean },
  ) => api.post<Message>(`/conversations/${id}/messages/approved`, body, SLOW).then((r) => r.data),
  sendFile: (id: string, body: { file: File; caption: string; clientId: string; replyTo?: string }) => {
    const form = new FormData();
    form.append('file', body.file, body.file.name);
    if (body.caption) form.append('caption', body.caption);
    form.append('clientId', body.clientId);
    if (body.replyTo) form.append('replyTo', body.replyTo);
    return api.post<Message>(`/conversations/${id}/messages/media`, form, UPLOAD).then((r) => r.data);
  },
  retry: (id: string, messageId: string) =>
    api.post<Message>(`/conversations/${id}/messages/${messageId}/retry`, undefined, UPLOAD).then((r) => r.data),
  /** `undo` gives back the reaction that this person's own replaced or took away. */
  react: (id: string, messageId: string, body: { emoji: string | null; undo?: boolean }) =>
    api.put<Message>(`/conversations/${id}/messages/${messageId}/reaction`, body, SLOW).then((r) => r.data),
  /** An answer to one message: those after it stay in "Needs reply". */
  keepWaiting: (id: string, messageId: string) =>
    api.post<Conversation>(`/conversations/${id}/messages/${messageId}/keep-waiting`).then((r) => r.data),
  markRead: (id: string) => api.post<void>(`/conversations/${id}/read`).then((r) => r.data),
  /** `count` is 0 to mark the messages as read, or what it was before to undo that. */
  updateUnread: (id: string, body: { marked: boolean; count?: number }) =>
    api.put<Conversation>(`/conversations/${id}/unread`, body).then((r) => r.data),
  updateStatus: (id: string, status: ConversationStatus) =>
    api.patch<Conversation>(`/conversations/${id}/status`, { status }).then((r) => r.data),
  assign: (id: string, userId?: string) =>
    api.post<Conversation>(`/conversations/${id}/assignment`, { userId }).then((r) => r.data),
  unassign: (id: string) =>
    api.delete<Conversation>(`/conversations/${id}/assignment`).then((r) => r.data),
  /** Without `userId` it is yours. Managers put back the one of whoever has the chat. */
  setReminder: (id: string, body: { at: string; userId?: string }) =>
    api.put<Conversation>(`/conversations/${id}/reminder`, body).then((r) => r.data),
  removeReminder: (id: string) => api.delete<Conversation>(`/conversations/${id}/reminder`).then((r) => r.data),
  gaps: (id: string) => api.get<ChatGap[]>(`/conversations/${id}/gaps`).then((r) => r.data),
  events: (id: string) => api.get<ChatEvent[]>(`/conversations/${id}/events`).then((r) => r.data),
  notes: (id: string) => api.get<Note[]>(`/conversations/${id}/notes`).then((r) => r.data),
  addNote: (id: string, body: { text: string; mentionedUserIds: string[] }) =>
    api.post<Note>(`/conversations/${id}/notes`, body).then((r) => r.data),
  mentionable: (id: string) =>
    api.get<Mentionable[]>(`/conversations/${id}/mentionable`).then((r) => r.data),
  addLabel: (id: string, labelId: string) =>
    api.put<unknown>(`/conversations/${id}/labels/${labelId}`).then(() => undefined),
  removeLabel: (id: string, labelId: string) =>
    api.delete<unknown>(`/conversations/${id}/labels/${labelId}`).then(() => undefined),
};

export const labelsApi = {
  list: () => api.get<Label[]>('/labels').then((r) => r.data),
  create: (name: string) => api.post<Label>('/labels', { name }).then((r) => r.data),
  remove: (id: string) => api.delete<unknown>(`/labels/${id}`).then(() => undefined),
};

export const savedRepliesApi = {
  list: () => api.get<SavedReply[]>('/saved-replies').then((r) => r.data),
  create: (body: { title: string; text: string }) =>
    api.post<SavedReply>('/saved-replies', body).then((r) => r.data),
  update: (id: string, body: { title: string; text: string }) =>
    api.put<SavedReply>(`/saved-replies/${id}`, body).then((r) => r.data),
  remove: (id: string) => api.delete<unknown>(`/saved-replies/${id}`).then(() => undefined),
};

export interface ApprovedText {
  name: string;
  text: string;
  language: string;
  examples: Record<string, string>;
  /** The person was told that this one is sent as advertising. */
  asAdvertising: boolean;
}

export const approvedApi = {
  list: () => api.get<ApprovedMessages>('/approved-messages').then((r) => r.data),
  create: (body: ApprovedText & { wabaId: string; purpose: ApprovedMessage['purpose'] }) =>
    api.post<ApprovedMessage>('/approved-messages', body, SLOW).then((r) => r.data),
  /** A new text for one that was not sent yet, was refused, or counts as advertising. */
  resend: (id: string, body: ApprovedText) =>
    api.put<ApprovedMessage>(`/approved-messages/${id}`, body, SLOW).then((r) => r.data),
  allow: (id: string) => api.post<ApprovedMessage>(`/approved-messages/${id}/allow`).then((r) => r.data),
  stop: (id: string) => api.post<ApprovedMessage>(`/approved-messages/${id}/stop`).then((r) => r.data),
  opened: (id: string) => api.post<ApprovedMessage>(`/approved-messages/${id}/opened`).then((r) => r.data),
  /** This person was told what approved messages are. */
  seen: () => api.post<unknown>('/approved-messages/seen').then(() => undefined),
  remove: (id: string) => api.delete<unknown>(`/approved-messages/${id}`, SLOW).then(() => undefined),
};

/** Who to write to: a phone number with its country code, or somebody known. */
export type NewChatTo = { whatsappNumberId: string } & ({ phone: string } | { contactId: string; chatId?: string });

export const newChatsApi = {
  options: () => api.get<NewChatOptions>('/new-chats/options').then((r) => r.data),
  people: (q: string) => api.get<KnownPerson[]>('/new-chats/people', { params: { q } }).then((r) => r.data),
  lookUp: (to: NewChatTo) => api.post<LookUp>('/new-chats/look-up', to).then((r) => r.data),
  /** Never sent without `agreed`. The same clientId is not sent twice. */
  start: (
    body: NewChatTo & {
      name?: string;
      agreed: boolean;
      approvedMessageId?: string;
      values?: Record<string, string>;
      isAdvertising?: boolean;
      text: string;
      clientId: string;
    },
  ) => api.post<{ conversationId: string; message: Message }>('/new-chats', body).then((r) => r.data),
  permissions: (conversationId: string) =>
    api.get<{ permissions: Permission[] }>(`/new-chats/permission/${conversationId}`).then((r) => r.data.permissions),
};
