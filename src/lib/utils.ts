import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() ?? '')
    .join('');
}

/** How one of the user's own numbers is named wherever a chat or filter refers to it. */
export function numberLabel(n: { displayName: string; displayPhone: string }): string {
  return `${n.displayName} · ${formatPhone(n.displayPhone)}`;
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
