import { formatPhone } from '@/lib/utils';
import type { PhoneApp, UnlinkReason, WhatsAppNumber } from '@/types/api';

/** Words for numbers that people also use in the WhatsApp Business app on a phone. */

const UNLINKED: Record<UnlinkReason, string> = {
  HERE: 'Disconnected here. WhatsApp Business on the phone still works.',
  PHONE_APP: 'Disconnected in WhatsApp Business on the phone.',
  PHONE_UNUSED: 'WhatsApp ended the connection because the phone was not used for about two weeks.',
  LINK_UNUSED: 'WhatsApp ended the connection because it was not used for about a month.',
  NUMBER_CHANGED: 'WhatsApp Business on the phone now uses another number.',
  PERSONAL_APP: 'This number moved to the personal WhatsApp app. Move it back to WhatsApp Business first.',
  REREGISTERED: 'WhatsApp Business was set up again on the phone, which ended the connection.',
  META: 'Meta ended the connection.',
};

/** `next` is what this person can do about a sign-in that stopped halfway. */
export const whyUnlinked = ({ unlinkReason }: PhoneApp, next?: string): string =>
  unlinkReason
    ? `${UNLINKED[unlinkReason]} Your chats are safe here.`
    : ['Connecting did not finish.', next].filter(Boolean).join(' ');

/** "with +1 555 000 1000", on one line. Not everybody in a team has the phone at hand, or knows which it is. */
export const phoneWith = ({ displayPhone }: Pick<WhatsAppNumber, 'displayPhone'>): string | null => {
  const phone = formatPhone(displayPhone);
  return phone ? `with ${phone.replaceAll(' ', '\u00a0')}` : null;
};
export const ANSWER_ON_PHONE = 'Answer on the phone that uses this number.';

const count = (n: number, one: string, many: string): string => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
const messages = (n: number): string => count(n, 'older message', 'older messages');

export interface ImportStatus {
  text: string;
  /** For screen readers: the same until the state changes, unlike a percentage. */
  announce: string;
  /** What to do or know, where there is room for it. */
  hint?: string;
  busy: boolean;
  problem: boolean;
}

/** How copying the older chats is going, or how it ended. */
export function importStatus(p: PhoneApp): ImportStatus {
  const status = (text: string, hint?: string, kind?: 'busy' | 'problem'): ImportStatus => ({
    text,
    announce: p.historyState === 'RUNNING' ? 'Adding older chats' : text,
    hint,
    busy: kind === 'busy',
    problem: kind === 'problem',
  });
  const keepOpen =
    'You can close this window. Open WhatsApp Business on your phone and keep it open. This often takes minutes, but can take up to a day. New messages already arrive.';
  const again =
    'To try again, disconnect it on your phone (WhatsApp Business, then Settings, Account, Business Platform), then connect it here again.';
  switch (p.historyState) {
    case 'WAITING':
      return status('Asking WhatsApp for your older chats', keepOpen, 'busy');
    case 'REQUESTED':
      return status('Waiting for your older chats', keepOpen, 'busy');
    case 'RUNNING':
      return status(`Adding older chats: ${p.progress}%`, keepOpen, 'busy');
    case 'DONE':
      return status(p.messages ? `${messages(p.messages)} added` : 'There were no older messages to add');
    case 'DECLINED':
      return status(
        'Older chats were not shared',
        `Only new messages appear here, because sharing was turned off in Meta’s window. ${again}`,
      );
    case 'STALLED':
      return p.messages
        ? status(
            `Only some older chats were added (${count(p.messages, 'message', 'messages')}). They are safe here.`,
            `WhatsApp stopped at ${p.progress}%. ${again}`,
            'problem',
          )
        : status('WhatsApp did not send any older chats', again, 'problem');
    case 'FAILED':
      return status('Older chats could not be added', again, 'problem');
  }
}

export const namesText = (p: PhoneApp): string | null =>
  p.names ? `${count(p.names, 'name', 'names')} from the phone’s contact list` : null;

const SHOW_RESULT_MS = 24 * 60 * 60_000;

/** The line under a number: while something is going on, and for a day after it ended. */
export function importLine(p: PhoneApp, now: number): ImportStatus | null {
  const status = importStatus(p);
  const recent = p.finishedAt && now - new Date(p.finishedAt).getTime() < SHOW_RESULT_MS;
  return status.busy || recent ? status : null;
}
