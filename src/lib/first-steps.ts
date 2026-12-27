import { contactName, listOf } from '@/lib/format';
import { numberName } from '@/lib/number-name';
import { canSend, isWorking } from '@/lib/number-problems';
import type { PopupState } from '@/lib/stores/alert.store';
import { formatPhone } from '@/lib/utils';
import type { Conversation, MyFirstSteps, WhatsAppNumber } from '@/types/api';

export interface FirstStep {
  id: 'connect' | 'given' | 'reply' | 'alerts' | 'approved' | 'invite';
  isDone: boolean;
  title: string;
  text: string;
  /** Nothing to press now: something else must happen first. */
  isWaiting?: boolean;
  /** For "approved": it says what is next. */
  button?: string;
  /** For "reply": where to write to. */
  number?: WhatsAppNumber;
  /** For "reply": a customer who waits already. */
  chat?: Conversation;
}

/** It worked once. A number that was lost since then has its own notice. */
const wasConnected = (n: WhatsAppNumber): boolean => n.isConnected || !!n.outage || !!n.lastInboundAt;

export function stepsOf({
  steps,
  isManager,
  managers,
  numbers,
  popups,
  isTouch,
  isMailed,
  chat,
}: {
  steps: NonNullable<MyFirstSteps['steps']>;
  isManager: boolean;
  /** The other owners and admins. */
  managers: string[];
  numbers: WhatsAppNumber[];
  popups: PopupState;
  isTouch: boolean;
  /** Emails about customers go out to this person. */
  isMailed: boolean;
  /** Waits for an answer that this person can give. */
  chat: Conversation | undefined;
}): FirstStep[] {
  const nameOf = (n: WhatsAppNumber): string => numberName(n, numbers);
  const connected = numbers.find((n) => wasConnected(n) && isWorking(n)) ?? numbers.find(wasConnected);
  const usable = numbers.find(canSend);
  const names = numbers.map(nameOf);
  const listed = listOf(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names, 'and');

  const first: FirstStep = isManager
    ? {
        id: 'connect',
        isDone: !!connected,
        title: 'Connect a WhatsApp number',
        text: connected
          ? isWorking(connected)
            ? `${nameOf(connected)} is connected.`
            : `${nameOf(connected)} does not work right now. Numbers says what to do.`
          : numbers.length > 0
            ? `${nameOf(numbers[0])} is added, but not connected yet.`
            : 'Have the phone with that number next to you.',
      }
    : {
        id: 'given',
        isDone: numbers.length > 0,
        title: 'Get a number',
        text:
          numbers.length > 0
            ? `You can answer from ${listed}.`
            : `Ask ${managers.length === 0 || managers.length > 3 ? 'an owner or admin' : listOf(managers, 'or')} to give you one. It appears here by itself.`,
        isWaiting: numbers.length === 0,
      };

  const reply: FirstStep = {
    id: 'reply',
    isDone: steps.hasReplied,
    title: 'Answer a first chat',
    text: steps.hasReplied
      ? 'Done. That is all there is to it.'
      : chat
        ? `${contactName(chat.contact)} waits for an answer.`
        : usable
          ? `Write to ${formatPhone(usable.displayPhone).replaceAll(' ', '\u00a0')} from another phone, then answer here.`
          : 'Possible once a number is there.',
    isWaiting: !chat && !usable,
    number: usable,
    chat,
  };

  const others = isMailed ? 'Sound and email are on.' : 'Sound is on.';
  const alerts: FirstStep = {
    id: 'alerts',
    // On a phone there is nothing to allow.
    isDone: popups !== 'default' || steps.hasChosenAlerts,
    title: 'Hear about new messages',
    text: isTouch
      ? `${isMailed ? 'An email tells you when a customer waits.' : 'A sound tells you while this page is on the screen.'} On a computer you can add pop-ups.`
      : steps.hasChosenAlerts
        ? 'You have chosen what tells you.'
        : popups === 'granted'
          ? isMailed
            ? 'Pop-ups, sound and email are on.'
            : 'Pop-ups and sound are on.'
          : popups === 'denied'
            ? `This browser blocks pop-ups. ${others}`
            : popups === 'none'
              ? others
              : `${others} Add pop-ups from your browser?`,
  };

  const list = [first, reply, alerts];
  // Only official numbers have them, and this app only when they are switched on.
  if (steps.approved && (numbers.length === 0 || numbers.some((n) => n.provider === 'META' && n.wabaId))) {
    list.push({
      id: 'approved',
      isDone: steps.approved === 'READY',
      title: 'Get an approved message ready',
      text: {
        READY: 'WhatsApp has approved it.',
        SENT: 'Sent to WhatsApp. This can take a day. Settings shows when it is ready.',
        REFUSED: 'WhatsApp did not approve it. You can change it and send it again.',
        NONE: 'WhatsApp lets you write in your own words for 24 hours after a customer writes. Later you need a message WhatsApp has approved. A new one can take a day to be approved.',
      }[steps.approved],
      isWaiting: numbers.length === 0 || steps.approved === 'SENT',
      button: steps.approved === 'REFUSED' ? 'Look at it' : 'Make a message',
    });
  }
  if (isManager && (steps.others > 0 || !steps.worksAlone)) {
    list.push({
      id: 'invite',
      isDone: steps.others > 0,
      title: 'Bring in your team',
      text: steps.otherName
        ? `${steps.otherName} is here.`
        : steps.others > 0
          ? `${steps.others} others are here.`
          : steps.invited > 0
            ? 'Invited, but not here yet. They join with the link you got.'
            : 'They see only the numbers you give them.',
    });
  }
  return list;
}
