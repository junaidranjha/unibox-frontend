/**
 * What to tell people when Meta's signup window ends without a connected number. The codes are from
 * https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/errors
 */

/** What Meta's window tells the page. */
export interface SignupMessage {
  type?: string;
  event?: string;
  data?: {
    phone_number_id?: string;
    /** Signup version 4 and older. */
    waba_id?: string;
    /** Version 5 and newer: the same id under a new name. */
    messaging_account_ids?: string[];
    current_step?: string;
    error_code?: string | number;
  };
}

const NOTHING = 'Nothing was connected.';

const EXPLAINED: [codes: number[], text: string][] = [
  [[4563015], 'Your WhatsApp Business app is too old. Update it on your phone, then start again.'],
  [
    [3441069],
    'This number uses the personal WhatsApp app. Only numbers in the WhatsApp Business app can be connected this way.',
  ],
  [
    [2655095, 2655048, 3441130],
    'This number is not in the WhatsApp Business app. Set it up there first, then start again.',
  ],
  [
    [3441045, 3441077],
    'WhatsApp does not allow this number yet. Keep using it in WhatsApp Business for a while, then try again.',
  ],
  [[3441042], 'WhatsApp does not offer this for numbers from your country yet.'],
  [
    [2655093, 3441049, 3441079, 3441095, 2655094],
    'This number is already connected to another product. On your phone, open WhatsApp Business, then Settings, Account, Business Platform, and disconnect it. Wait 15 minutes, then start again.',
  ],
  [[3441093, 3441145, 3441055], 'WhatsApp is still ending an earlier connection. Wait 15 minutes, then start again.'],
  [[3441104], 'WhatsApp uses this number for business broadcasts, so it cannot be connected now.'],
  [[3441112, 3441113, 3441127, 3441151], 'The code from Meta’s window did not work or ran out of time. Start again to get a new one.'],
  [[2655111, 3441107, 3441126], 'Meta has not yet allowed ingeniousTrio to connect numbers this way.'],
];

export function explainProblem(message: SignupMessage | null): string {
  const { event, data } = message ?? {};
  const code = Number(data?.error_code);
  if (code) {
    const known = EXPLAINED.find(([codes]) => codes.includes(code))?.[1];
    return `${known ?? 'Meta could not finish this. Wait a few minutes, then start again.'} ${NOTHING}`;
  }
  if (event?.startsWith('FINISH')) {
    return `Meta’s window was closed on its last page. ${NOTHING} Start again, and press Finish at the end.`;
  }
  if (event === 'CANCEL') return `You closed Meta’s window before the end. ${NOTHING}`;
  return `Meta’s window was closed, or did not open. ${NOTHING} If you saw no window, allow pop-ups for this page.`;
}
