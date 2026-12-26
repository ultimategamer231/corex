// The King James Bible (CHU-22): 66 books as files in public/kjv, one for each. This file
// knows the names and how a passage is written; lib/bible-text.ts fetches the words.

/** Name, chapters, and the short ways people write it. */
const LIST: [name: string, chapters: number, short: string][] = [
  ["Genesis", 50, "gen gn"],
  ["Exodus", 40, "ex exod exo"],
  ["Leviticus", 27, "lev lv"],
  ["Numbers", 36, "num nm nb"],
  ["Deuteronomy", 34, "deut dt deu"],
  ["Joshua", 24, "josh jos"],
  ["Judges", 21, "judg jdg"],
  ["Ruth", 4, "ru rth"],
  ["1 Samuel", 31, "1sam 1sa 1sm"],
  ["2 Samuel", 24, "2sam 2sa 2sm"],
  ["1 Kings", 22, "1kgs 1ki 1kin"],
  ["2 Kings", 25, "2kgs 2ki 2kin"],
  ["1 Chronicles", 29, "1chron 1chr 1ch"],
  ["2 Chronicles", 36, "2chron 2chr 2ch"],
  ["Ezra", 10, "ezr"],
  ["Nehemiah", 13, "neh ne"],
  ["Esther", 10, "est esth"],
  ["Job", 42, "jb"],
  ["Psalms", 150, "psalm ps psa pss"],
  ["Proverbs", 31, "prov pr prv pro"],
  ["Ecclesiastes", 12, "eccl ecc ec"],
  ["Song of Solomon", 8, "song songs songofsongs sos solomonssong"],
  ["Isaiah", 66, "isa is"],
  ["Jeremiah", 52, "jer"],
  ["Lamentations", 5, "lam"],
  ["Ezekiel", 48, "ezek eze ezk"],
  ["Daniel", 12, "dan dn"],
  ["Hosea", 14, "hos"],
  ["Joel", 3, "jl"],
  ["Amos", 9, "am"],
  ["Obadiah", 1, "obad ob"],
  ["Jonah", 4, "jon jnh"],
  ["Micah", 7, "mic"],
  ["Nahum", 3, "nah na"],
  ["Habakkuk", 3, "hab"],
  ["Zephaniah", 3, "zeph zep"],
  ["Haggai", 2, "hag"],
  ["Zechariah", 14, "zech zec"],
  ["Malachi", 4, "mal"],
  ["Matthew", 28, "matt mt mat"],
  ["Mark", 16, "mk mrk"],
  ["Luke", 24, "lk luk"],
  ["John", 21, "jn jhn"],
  ["Acts", 28, "act"],
  ["Romans", 16, "rom rm"],
  ["1 Corinthians", 16, "1cor 1co"],
  ["2 Corinthians", 13, "2cor 2co"],
  ["Galatians", 6, "gal"],
  ["Ephesians", 6, "eph"],
  ["Philippians", 4, "phil php"],
  ["Colossians", 4, "col"],
  ["1 Thessalonians", 5, "1thess 1thes 1th"],
  ["2 Thessalonians", 3, "2thess 2thes 2th"],
  ["1 Timothy", 6, "1tim 1ti"],
  ["2 Timothy", 4, "2tim 2ti"],
  ["Titus", 3, "tit"],
  ["Philemon", 1, "philem phm"],
  ["Hebrews", 13, "heb"],
  ["James", 5, "jas jam"],
  ["1 Peter", 5, "1pet 1pe 1pt"],
  ["2 Peter", 3, "2pet 2pe 2pt"],
  ["1 John", 5, "1jn 1joh"],
  ["2 John", 1, "2jn 2joh"],
  ["3 John", 1, "3jn 3joh"],
  ["Jude", 1, "jud"],
  ["Revelation", 22, "rev revelations rv"],
];

/** In the order of the Bible; a book's number is its place, from 1. */
export const BOOKS = LIST.map(([name, chapters]) => ({ name, chapters }));

/** The words of a book: `chapters[0][0]` is chapter 1 verse 1. Psalms have headings. */
export type BookText = { chapters: string[][]; headings?: Record<string, string> };

/** One passage. Without `from` the whole chapter; `to` is never before `from`. */
export type Passage = { book: number; chapter: number; from?: number; to?: number };

const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const NUMBER_WORD: [RegExp, string][] = [
  [/^\s*(first|1st|i)\s+/i, "1 "],
  [/^\s*(second|2nd|ii)\s+/i, "2 "],
  [/^\s*(third|3rd|iii)\s+/i, "3 "],
];

const BY_NAME = new Map<string, number>();
LIST.forEach(([name, , short], i) => {
  for (const k of [key(name), ...short.split(" ")]) BY_NAME.set(k, i + 1);
});

export const bookName = (book: number) => BOOKS[book - 1]?.name ?? "";
export const chaptersOf = (book: number) => BOOKS[book - 1]?.chapters ?? 0;

/** "Psalm 100", "Luke 2" */
export function chapterName(book: number, chapter: number): string {
  return `${book === 19 ? "Psalm" : bookName(book)} ${chapter}`;
}

/** "Luke 2:1-20" */
export function passageName({ book, chapter, from, to }: Passage): string {
  const name = chapterName(book, chapter);
  if (!from) return name;
  return `${name}:${from}${to && to > from ? `-${to}` : ""}`;
}

/** Reads what somebody typed: "John 3:16", "ps 23", "1 cor 13:4-7", "Jude 3". Null for words. */
export function readPassage(text: string): Passage | null {
  let clean = text.trim().replace(/[–—]/g, "-");
  for (const [pattern, digit] of NUMBER_WORD) clean = clean.replace(pattern, digit);
  const m =
    /^((?:[123]\s*)?[a-z][a-z' .]*?)\.?\s*(?:(\d{1,3})(?:\s*[:.v]\s*(\d{1,3})(?:\s*-\s*(\d{1,3}))?)?)?$/i.exec(
      clean,
    );
  if (!m) return null;
  const book = BY_NAME.get(key(m[1] ?? ""));
  if (!book) return null;
  const numbers = [m[2], m[3], m[4]].map((n) => (n ? Number(n) : undefined));
  let [chapter, from] = numbers;
  const to = numbers[2];
  if (chapter === undefined) {
    // "is" or "am" alone is a word to look for, "Isaiah" and "Psalm" are books.
    const typed = key(m[1] ?? "");
    return typed === key(bookName(book)) || typed === "psalm" ? { book, chapter: 1 } : null;
  }
  if (chaptersOf(book) === 1 && from === undefined && chapter > 1) [chapter, from] = [1, chapter];
  if (chapter < 1 || chapter > chaptersOf(book)) return null;
  if (!from) return { book, chapter };
  return to && to > from ? { book, chapter, from, to } : { book, chapter, from };
}

/** The chapter before or after, across books. */
export function nextChapter({ book, chapter }: Passage, step: 1 | -1): Passage | null {
  const n = chapter + step;
  if (n >= 1 && n <= chaptersOf(book)) return { book, chapter: n };
  const other = book + step;
  if (other < 1 || other > BOOKS.length) return null;
  return { book: other, chapter: step === 1 ? 1 : chaptersOf(other) };
}

/** Pressing a verse: chooses it, makes the choice longer, or lets it go again. */
export function pressVerse(at: Passage, verse: number): Passage {
  const { book, chapter, from, to = from } = at;
  if (!from || !to || from !== to) return { book, chapter, from: verse };
  if (from === verse) return { book, chapter };
  return { book, chapter, from: Math.min(from, verse), to: Math.max(from, verse) };
}

export const inPassage = ({ from, to = from }: Passage, verse: number) =>
  from !== undefined && to !== undefined && verse >= from && verse <= to;

/** The words of a passage with where they are from, for a message or the clipboard. */
export function quote(at: Passage, verses: readonly string[]): string {
  const words = at.from ? verses.slice(at.from - 1, at.to ?? at.from) : verses;
  return `${words.join(" ")}\n${passageName(at)} (KJV)`;
}

/** Letters and single spaces: "Beth-el's" and "bethels" are the same. */
export const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[-'’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// Cleaning 31,102 verses is the slow part of a search, above all on a cheap phone: once for
// each book, for as long as the book is open.
const cleaned = new WeakMap<BookText, string[][]>();
function cleanVerses(book: BookText): string[][] {
  let verses = cleaned.get(book);
  if (!verses) {
    verses = book.chapters.map((chapter) => chapter.map((verse) => ` ${plain(verse)}`));
    cleaned.set(book, verses);
  }
  return verses;
}

export type Found = { book: number; chapter: number; verse: number; text: string };

/** Verses with every word, those with the exact words in a row first, in the Bible's order. */
export function searchBible(
  books: readonly BookText[],
  text: string,
  most = 50,
): { total: number; found: Found[] } {
  const wanted = plain(text);
  if (wanted.length < 2) return { total: 0, found: [] };
  const words = [...new Set(wanted.split(" "))].map((w) => ` ${w}`);
  const exact: Found[] = [];
  const other: Found[] = [];
  books.forEach((b, i) => {
    cleanVerses(b).forEach((verses, c) => {
      verses.forEach((has, v) => {
        if (!words.every((w) => has.includes(w))) return;
        const text = b.chapters[c]?.[v] ?? "";
        const hit = { book: i + 1, chapter: c + 1, verse: v + 1, text };
        (has.includes(` ${wanted}`) ? exact : other).push(hit);
      });
    });
  });
  return { total: exact.length + other.length, found: [...exact, ...other].slice(0, most) };
}
