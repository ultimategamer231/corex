// Turns text into letters with their places. Every width comes from the font files, so a
// line breaks at the same word on the screen, in the picture and in the PDF (TOOL-05).
import type { Font } from "./font";
import { chain, type Face, type FontFile, fontOf } from "./fonts";

export type TextStyle = {
  face: Face;
  size: number;
  color: string;
  /** Space between letters, as a share of the size. */
  track?: number;
  /** Numbers of the same width, for amounts under each other. */
  tab?: boolean;
};

/** Letters of one font file, with their places from the start of the line. */
export type Run = { file: FontFile; glyphs: number[]; chars: string[]; xs: number[] };
export type Shaped = { runs: Run[]; width: number };

/** What a drawing found out about the letters: files to load, and signs nobody can draw. */
export type LetterReport = { wanted: Set<FontFile>; missing: Set<string> };
export const letterReport = (): LetterReport => ({ wanted: new Set(), missing: new Set() });

/**
 * Text as it can be drawn: tabs become spaces, and signs that only steer the text are gone.
 * Line breaks stay.
 */
export function cleanText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?|[\u2028\u2029\u0085]/g, "\n")
    .replace(/[\t\v\f\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/[\u2010\u2011]/g, "-")
    .replace(
      /[\0-\t\v-\x1f\x7f\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ue000-\uf8ff\ufe00-\ufe0f\ufeff]/g,
      "",
    );
}

type Letter = { file: FontFile; font: Font; glyph: number };

function find(char: string, face: Face, report: LetterReport): Letter | null {
  const code = char.codePointAt(0) ?? 0;
  for (const file of chain[face]) {
    const font = fontOf(file);
    if (!font) {
      report.wanted.add(file);
      return null;
    }
    const glyph = font.glyphOf(code);
    if (glyph !== undefined) return { file, font, glyph };
  }
  report.missing.add(char);
  return null;
}

/** Where the font files keep their digits of one width (scripts/make-fonts.py). */
const EVEN = 0xe030 - 48;

/** One line of text. Signs that no font has are left out and named in the report. */
export function shape(text: string, style: TextStyle, report: LetterReport): Shaped {
  const { size, track = 0, tab = false } = style;
  const runs: Run[] = [];
  let run: Run | undefined;
  let before: Letter | undefined;
  let x = 0;
  for (const char of text) {
    const even = tab && char >= "0" && char <= "9";
    const drawn = even ? String.fromCharCode(char.charCodeAt(0) + EVEN) : char;
    const letter = find(drawn, style.face, report);
    if (!letter) continue;
    const { font, glyph, file } = letter;
    const scale = size / font.em;
    if (before?.font === font && !tab) x += font.kern(before.glyph, glyph) * scale;
    if (run?.file !== file) {
      run = { file, glyphs: [], chars: [], xs: [] };
      runs.push(run);
    }
    run.glyphs.push(glyph);
    run.chars.push(char);
    run.xs.push(x);
    // Tight headings keep a clear space between their words.
    const after = char === " " && track < 0 ? 0.05 : track;
    x += font.width(glyph) * scale + after * size;
    before = letter;
  }
  // The space after the last letter does not count.
  return { runs, width: Math.max(0, x - (runs.length ? track * size : 0)) };
}

export type Span = { text: string; style: TextStyle; from: string };
export type LinePart = { shaped: Shaped; x: number; style: TextStyle; from: string; text: string };
export type Line = { parts: LinePart[]; width: number };

/** Words and the spaces between them. A phone number with its spaces is one word. */
export const wordsOf = (text: string): string[] =>
  text.match(/\s+|\+\d{1,3}(?: \d{2,4}){2,4}(?!\d)|[^\s]+/g) ?? [];

/**
 * Breaks text into lines of at most `width`. Words that are too long, such as an address of
 * a website, break inside, after a sign like "/" or "@" where there is one.
 */
export function breakLines(spans: Span[], width: number, report: LetterReport): Line[] {
  const lines: Line[] = [];
  // Rounding must not push a word to the next line that was measured to fit exactly.
  const room = width + 0.01;
  let line: Line = { parts: [], width: 0 };
  let current = "";
  const measure = (text: string, span: Span) => shape(text, span.style, report).width;

  for (const span of spans) {
    let start = line.width;
    current = "";
    const put = () => {
      if (current) {
        const shaped = shape(current, span.style, report);
        line.parts.push({ shaped, x: start, style: span.style, from: span.from, text: current });
        line.width = start + shaped.width;
      }
      current = "";
      start = line.width;
    };
    const next = () => {
      current = current.trimEnd();
      put();
      lines.push(line);
      line = { parts: [], width: 0 };
      start = 0;
    };
    const paragraphs = cleanText(span.text).split("\n");
    paragraphs.forEach((paragraph, i) => {
      if (i > 0) next();
      for (const word of wordsOf(paragraph)) {
        if (/^\s/.test(word)) {
          // A line never starts with a space, except inside a sentence of several styles.
          if (current || line.parts.length > 0) current += " ";
          continue;
        }
        if (start + measure(current + word, span) <= room) {
          current += word;
          continue;
        }
        if (current.trim() || line.parts.length > 0) next();
        if (measure(word, span) <= room) {
          current = word;
          continue;
        }
        let rest = word;
        while (measure(rest, span) > room) {
          const cut = cutWord(rest, (part) => measure(part, span) <= room);
          // One letter wider than the place: it stands over the edge rather than getting lost.
          if (cut >= rest.length) break;
          current = rest.slice(0, cut);
          rest = rest.slice(cut);
          next();
        }
        current = rest;
      }
    });
    put();
  }
  lines.push(line);
  return lines;
}

/** How much of a long word fits: at least one letter, best up to a sign inside it. */
function cutWord(word: string, fits: (part: string) => boolean): number {
  const letters = [...word];
  let count = 1;
  let [low, high] = [1, letters.length];
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (fits(letters.slice(0, middle).join(""))) {
      count = middle;
      low = middle + 1;
    } else high = middle - 1;
  }
  const part = letters.slice(0, count).join("");
  const sign = Math.max(...["/", "@", ".", "-", "_", " "].map((s) => part.lastIndexOf(s)));
  // A break after the sign, unless that leaves the line nearly empty.
  return sign > part.length * 0.4 && sign + 1 < word.length ? sign + 1 : part.length;
}
