/**
 * The text of an approved message while somebody writes it. The backend checks the same again
 * (approved-messages/text.ts there), so change both.
 */

/** As Meta writes them. */
export const LANGUAGES: Record<string, string> = {
  en: 'English',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  ar: 'Arabic',
  ur: 'Urdu',
};

const LONGEST = 1024;
const BLANK = /\[([^[\]\n]{1,40})\]/g;
const PIECES = /(\[[^[\]\n]{1,40}\])/;

/** The names of the blanks, each once, in the order they appear. */
export const blanksOf = (text: string): string[] => [
  ...new Set([...text.matchAll(BLANK)].map((m) => m[1].trim()).filter(Boolean)),
];

/** The text in pieces. The blanks are the ones with a name. */
export const piecesOf = (text: string): Array<{ text: string; blank?: string }> =>
  text.split(PIECES).map((piece, i) => (i % 2 ? { text: piece, blank: piece.slice(1, -1).trim() } : { text: piece }));

/** The text that the customer gets. The server compares it with its own, so spaces have to be the same. */
export const filledText = (text: string, values: Record<string, string>): string =>
  text.replace(BLANK, (_, name: string) => values[name.trim()] ?? '');
export const cleanValue = (value: string): string => value.replace(/[\s\0]+/g, ' ').trim();

/** The server takes no more in one blank. */
const LONGEST_VALUE = 200;
/** Said while it is too long. Nothing is cut off, because a part of a sentence can say the opposite. */
export function tooLong(blank: string, value: string | undefined): string | null {
  const over = cleanValue(value ?? '').length - LONGEST_VALUE;
  return over > 0 ? `${LONGEST_VALUE} characters at most for “${blank}”: ${over} too many.` : null;
}

/** Meta takes two texts for the same when only the names of their blanks differ. */
export const sameWords = (a: string, b: string): boolean => words(a) === words(b);
const words = (text: string): string => text.replace(BLANK, '#').replace(/\s+/g, ' ').trim().toLowerCase();

/** What WhatsApp refuses for certain, said before anybody waits a day for it. */
export function problemWith(typed: string): string | null {
  const text = typed.trim();
  if (!text) return null;
  if (/\{\{|\}\}/.test(text)) return 'WhatsApp keeps {{ and }} for itself. Write a blank like this: [Date].';
  if (/\[\s*\]/.test(text) || /[[\]]/.test(text.replace(BLANK, ''))) {
    return 'A blank needs a name between [ and ], such as [Date].';
  }
  if (/^\[/.test(text)) {
    return 'WhatsApp refuses a message that starts with a blank. Put a word before it, such as “Hello”.';
  }
  if (/\][\s.,!?:;…]*$/.test(text)) {
    return 'WhatsApp refuses a message that ends with a blank. Add a few words after it.';
  }
  if (/\][\s.,;:/-]*\[/.test(text)) {
    return 'WhatsApp refuses two blanks side by side. Put a word between them, or make them one blank.';
  }
  let blanks = 0;
  const atMeta = text.replace(BLANK, () => `{{${++blanks}}}`);
  const over = Math.max(text.length, atMeta.length) - LONGEST;
  return over > 0 ? `${over} character${over === 1 ? '' : 's'} too many for an approved message.` : null;
}

/** Meta gives no figure for this one, so it is only said. Sending is allowed. */
export function warningWith(text: string): string | null {
  const blanks = text.match(BLANK)?.length ?? 0;
  const others = text.replace(BLANK, ' ').split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;
  return blanks > 0 && others < 2 * blanks + 1
    ? 'WhatsApp may refuse this: many blanks for so few words. Add words, or send it as it is.'
    : null;
}
