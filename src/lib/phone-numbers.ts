import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
  type CountryCode,
  type PhoneNumber,
} from 'libphonenumber-js/max';

/** Reading a phone number as people type it. Its list of countries is large, so only the new chat window loads this. */

export type { CountryCode } from 'libphonenumber-js/max';

const names = new Intl.DisplayNames(['en'], { type: 'region' });
const nameOf = (code: CountryCode): string => names.of(code) ?? code;
/** Several countries share these codes, and a number that is not complete does not say which one it is. +1 has no such main one. */
const MAIN: Record<string, CountryCode> = { 44: 'GB', 7: 'RU', 39: 'IT', 47: 'NO', 61: 'AU', 212: 'MA', 262: 'RE', 358: 'FI', 590: 'GP', 599: 'CW' };

export const COUNTRIES = getCountries()
  .map((code) => ({ code, name: `${nameOf(code)} (+${getCountryCallingCode(code)})` }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Contacts programs and web pages put signs around a number that are not part of it, some of which nobody can see. */
export function cleanPhone(typed: string): string {
  const text = typed
    .normalize('NFKC') // wide digits, special spaces
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/\p{Cf}/gu, '')
    .replace(/[\p{Pd}\u2212]/gu, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const link = /^(?:https?:\/\/)?(?:www\.)?(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?(?:.*&)?phone=)(?:\+|%2b)?(\d+)/i.exec(text);
  if (link) return `+${link[1]}`;
  return text
    .replace(/^(?:tel|whatsapp|phone|mobile):\s*/i, '')
    .replace(/(?<=\d.*\d)\s*(?:;\s*ext=|,?\s*(?:ext(?:ension)?\.?|x|#)\s*)\d{1,6}$/i, '')
    .replace(/^00/, '+')
    // WhatsApp shows Mexican mobiles as +52 1 and ten digits. Only the ten are the number.
    .replace(/^(\+?)52\D*1(?=(?:\D*\d){10}\D*$)/, '$152 ');
}

const isPhoneText = (clean: string): boolean => /^\+?[\d\s()./-]+$/.test(clean) && /\d/.test(clean);
export const looksLikePhone = (typed: string): boolean => isPhoneText(cleanPhone(typed));
/** Without a "+" or "00", so the country can be missing. */
export const isLocal = (typed: string): boolean => {
  const text = cleanPhone(typed);
  return isPhoneText(text) && !text.startsWith('+');
};

/** Whether the second one is the first with a digit or two added, taken away or corrected. */
export function isSameTyping(before: string, after: string): boolean {
  const [a, b] = [before, after].map((t) => cleanPhone(t).replace(/\D/g, ''));
  const least = Math.min(a.length, b.length);
  let start = 0;
  while (start < least && a[start] === b[start]) start++;
  let end = 0;
  while (end < least - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return start + end >= Math.min(least, Math.max(a.length, b.length) - 2);
}

/** "the United Kingdom (+44)" */
function inWords(code: CountryCode): string {
  const name = nameOf(code);
  const the = /^(United|Netherlands|Philippines|Bahamas|Maldives|Dominican|Central|Cayman|Faroe|Falkland|Cook|Marshall|Solomon)/;
  return `${the.test(name) ? 'the ' : ''}${name} (+${getCountryCallingCode(code)})`;
}

export type Read =
  /** Too few digits to say anything. */
  | { state: 'MORE' }
  /** The server refuses it too. */
  | { state: 'BAD'; isShort: boolean; text: string }
  /** Two numbers that both exist, one of this country and one with the code of another. Only the person knows. */
  | { state: 'WHICH'; phones: [string, string] }
  | {
      state: 'OK';
      phone: string;
      country: string | null;
      /** What is odd about it. Null when numbers like this exist. New kinds of numbers come up, so the person may know better. */
      doubt: string | null;
      /** It was typed without a "+", but the country code was there. */
      isCodeFound: boolean;
      /** What else it can mean. */
      other: string | null;
    };

/** WhatsApp takes no number that is shorter or longer. */
const whole = (number: PhoneNumber | undefined): PhoneNumber | undefined =>
  number?.isPossible() && /^\+\d{7,15}$/.test(number.number) ? number : undefined;
const isMobile = (number: PhoneNumber): boolean => ['MOBILE', 'FIXED_LINE_OR_MOBILE'].includes(number.getType() ?? '');
const placeOf = (number: PhoneNumber | undefined): CountryCode | undefined => number && (number.country ?? MAIN[number.countryCallingCode]);

/** `chosen` is a country that the person chose, `home` the one we suggest. */
export function readPhone(typed: string, chosen: CountryCode | null, home: CountryCode): Read {
  const text = cleanPhone(typed);
  const digits = text.replace(/\D/g, '');
  if (digits.length < 4) return { state: 'MORE' };
  if (text.startsWith('+')) return about(text);

  const country = chosen ?? home;
  const withCode = (other?: string | null): Read => {
    const read = about(`+${digits}`, undefined, other);
    return read.state === 'OK' ? { ...read, isCodeFound: true } : read;
  };
  const local = whole(parsePhoneNumberFromString(text, country));
  const abroad = whole(parsePhoneNumberFromString(`+${digits}`));
  if (digits.startsWith('0') || !abroad) return about(text, country);
  if (!local) return abroad.isValid() ? withCode() : about(text, country);
  // As in lists and links: the own country's code without the "+". At home people dial a mobile with a 0 there.
  const hasOwnCode = digits.length > 10 && digits.startsWith(getCountryCallingCode(country));
  if (local.number === abroad.number || (hasOwnCode && abroad.isValid() && isMobile(abroad) && !isMobile(local))) return withCode();
  const otherLocal = local.isValid() || digits.length <= 10 ? local.number : null;
  if (hasOwnCode && !abroad.isValid() && !isMobile(local)) return withCode(otherLocal);
  if (!abroad.isValid()) return about(text, country);
  if (chosen) return about(text, country, abroad.number);
  const isLikelyLocal = local.isValid() ? isMobile(local) || !isMobile(abroad) : digits.length <= 10;
  if (!isLikelyLocal) return withCode(otherLocal);
  return { state: 'WHICH', phones: [local.number, abroad.number] };
}

/** With a `country`, the number is read as people dial it there. */
function about(text: string, country?: CountryCode, other: string | null = null): Read {
  const number = parsePhoneNumberFromString(text, country);
  const place = placeOf(number) ?? country;
  const where = place ? inWords(place) : number ? `+${number.countryCallingCode}` : '';
  if (number && whole(number)) {
    const doubt = number.isValid() ? null : `This number does not look right${where && ` for ${where}`}.`;
    const from = placeOf(number);
    return { state: 'OK', phone: number.number, country: from ? nameOf(from) : null, doubt, isCodeFound: false, other };
  }
  const bad = (isShort: boolean, what: string): Read => ({ state: 'BAD', isShort, text: what });
  switch (number && number.number.length > 16 ? 'TOO_LONG' : validatePhoneNumberLength(text, country)) {
    case 'INVALID_COUNTRY':
      return bad(false, `We don’t know a country with the code +${text.replace(/\D/g, '').slice(0, 3)}. Check the start of the number.`);
    case 'TOO_LONG':
      return bad(false, `This number is too long${where && ` for ${where}`}.`);
    default:
      return bad(true, `This number is too short${where && ` for ${where}`}.`);
  }
}

/** The country of one of the company's numbers, which most of its customers share. */
export const countryOf = (phone: string): CountryCode | undefined =>
  parsePhoneNumberFromString(`+${phone.replace(/\D/g, '')}`)?.country;
