import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** The first letters of two words. A name without any letter or digit gives its first emoji or sign. */
export function initials(name: string): string {
  const letters = name.split(/\s+/).flatMap((word) => /[\p{L}\p{N}]\p{M}*/u.exec(word)?.[0] ?? []);
  if (letters.length > 0) return letters.slice(0, 2).join('').toUpperCase();
  const [first] = new Intl.Segmenter().segment(name.trim());
  return first?.segment ?? '';
}

/** Country codes of one or two digits. All others have three. */
const SHORT_CODES =
  /^(?:[17]|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])/;

/** "+92 300 123 4567": the country code, then groups that are easy to read out. */
export function formatPhone(wa: string): string {
  const digits = wa.replace(/\D/g, '');
  if (digits.length < 8) return digits && `+${digits}`;
  const code = SHORT_CODES.exec(digits)?.[0] ?? digits.slice(0, 3);
  const rest = digits.slice(code.length);
  // Groups of three with a last one of four, or fours when that does not work out.
  const groups = rest.length % 3 === 1 ? /\d{3}(?=\d{4})|\d+$/g : rest.length % 3 === 0 ? /\d{3}/g : /\d{4}|\d+/g;
  return `+${code} ${rest.match(groups)!.join(' ')}`;
}
