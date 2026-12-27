import type { Contact } from '@/types/api';

/** What the message says until somebody changes it. */
export const ASK_TEXT = 'Could you share your phone number with us? Then we can call you.';
export const MAX_ASK = 1024;
/** WhatsApp's own words on the button. Customers see them in their language. */
export const SHARE = 'Share Contact Info';

/** For a customer without a name, a username or a number: the end of WhatsApp's id. */
const ID_NAME = 'Customer ID ';
export const idName = ({ hidden }: Contact): string => ID_NAME + (hidden?.tail ? `··${hidden.tail}` : 'unknown');

/** A number, a username or an id, which has no first name and no initials of its own. */
export const isNoName = (name: string): boolean => name.startsWith('+') || name.startsWith(ID_NAME);
