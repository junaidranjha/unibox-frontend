/**
 * Reads the formatting people type in WhatsApp: *bold*, _italic_, ~strike~, `code` and ```code```, and links.
 * The result is data, never HTML, so whatever a customer writes can only become one of these.
 */
export type Piece =
  | { kind: 'text' | 'code'; text: string }
  | { kind: 'link'; text: string; href: string }
  | { kind: 'bold' | 'italic' | 'strike'; pieces: Piece[] };

const STYLES = { '*': 'bold', _: 'italic', '~': 'strike' } as const;
type Marker = keyof typeof STYLES;

const FENCE = '```';
/** Without the full stop or bracket that often follows an address. */
const LINK =
  /https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]}'`]|(?<![\p{L}\p{N}@./-])www(?:\.[\p{L}\p{N}-]+){2,}(?:[/?#:][^\s<>"]*[^\s<>".,;:!?)\]}'`]|\/)?/giu;
const WORD = /[\p{L}\p{N}]/u;

export function readFormatting(text: string): Piece[] {
  const links = new Map([...text.matchAll(LINK)].map((m) => [m.index, m[0]]));
  return read(text, 0, text.length, links, []);
}

/** The words without their marks, for one line in a list. */
export const plainWords = (text: string): string => readFormatting(text).map(wordsOf).join('');
const wordsOf = (piece: Piece): string => ('pieces' in piece ? piece.pieces.map(wordsOf).join('') : piece.text);

/** `inside` are the styles already open. Each opens once, so the depth and the work stay small. */
function read(text: string, from: number, to: number, links: Map<number, string>, inside: Marker[]): Piece[] {
  const pieces: Piece[] = [];
  /** No end for this mark before here, so the rest of the line need not be searched again. */
  const noEndBefore: Record<string, number> = {};
  let plainFrom = from;
  let at = from;

  const add = (piece: Piece, next: number): void => {
    if (at > plainFrom) pieces.push({ kind: 'text', text: text.slice(plainFrom, at) });
    pieces.push(piece);
    at = plainFrom = next;
  };

  while (at < to) {
    const link = links.get(at);
    if (link) {
      // Its last character can be the mark that ends the style around it.
      const address = link.slice(0, to - at);
      add({ kind: 'link', text: address, href: /^www/i.test(address) ? `https://${address}` : address }, at + address.length);
      continue;
    }
    const mark = text[at]!;
    if (mark === '`' && text.startsWith(FENCE, at) && at >= (noEndBefore[FENCE] ?? 0)) {
      const end = text.indexOf(FENCE, at + FENCE.length);
      const code = end < 0 || end >= to ? '' : text.slice(at + FENCE.length, end);
      if (code.trim()) {
        add({ kind: 'code', text: code.replace(/^\n|\n$/g, '') }, end + FENCE.length);
        continue;
      }
      if (!code) noEndBefore[FENCE] = end < 0 ? to : end;
    }
    if (mark === '`' && text[at - 1] !== '`' && at >= (noEndBefore[mark] ?? 0)) {
      const end = endOfCode(text, at + 1, to);
      if (end.found) {
        add({ kind: 'code', text: text.slice(at + 1, end.at) }, end.at + 1);
        continue;
      }
      noEndBefore[mark] = end.at;
    }
    if (isMarker(mark) && !inside.includes(mark) && at >= (noEndBefore[mark] ?? 0) && opens(text, at, from)) {
      const end = endOf(text, mark, at + 1, to, links);
      if (end.found) {
        add({ kind: STYLES[mark], pieces: read(text, at + 1, end.at, links, [...inside, mark]) }, end.at + 1);
        continue;
      }
      noEndBefore[mark] = end.at;
    }
    at++;
  }
  if (at > plainFrom) pieces.push({ kind: 'text', text: text.slice(plainFrom, at) });
  return pieces;
}

const isMarker = (char: string): char is Marker => char in STYLES;
const isWord = (char: string | undefined): boolean => !!char && WORD.test(char);
const isSpace = (char: string | undefined): boolean => !char || /\s/.test(char);

/** As in WhatsApp, 2*3*4 and file_name_1 stay as they are. */
const opens = (text: string, at: number, from: number): boolean =>
  (at === from || !isWord(text[at - 1])) && !isSpace(text[at + 1]) && text[at + 1] !== text[at];

type End = { found: boolean; at: number };

/** The next `, with something between the two, on the same line. */
function endOfCode(text: string, from: number, to: number): End {
  let at = from;
  while (at < to && text[at] !== '`' && text[at] !== '\n') at++;
  return { found: at < to && text[at] === '`' && text[at + 1] !== '`' && !!text.slice(from, at).trim(), at };
}

/**
 * The mark that ends a style, on the same line. In a link only as its last character, because https://a.b/x_
 * is a whole address, but not in _see https://a.b/x_. Otherwise where the search stopped.
 */
function endOf(
  text: string,
  mark: Marker,
  from: number,
  to: number,
  links: Map<number, string>,
): End {
  for (let at = from; at < to; at++) {
    const link = links.get(at);
    if (link) {
      let last = Math.min(at + link.length, to) - 1;
      if (text[last] === mark && !isWord(text[last + 1])) {
        while (text[last - 1] === mark) last--;
        return { found: true, at: last };
      }
      at += link.length - 1;
      continue;
    }
    if (text[at] === '\n') return { found: false, at };
    if (text[at] === mark && at > from && !isSpace(text[at - 1]) && !isWord(text[at + 1])) return { found: true, at };
  }
  return { found: false, at: to };
}
