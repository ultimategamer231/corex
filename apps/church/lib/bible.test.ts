import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BOOKS,
  type BookText,
  chapterName,
  nextChapter,
  passageName,
  pressVerse,
  quote,
  readPassage,
  searchBible,
} from "./bible";

const folder = join(import.meta.dirname, "../public/kjv");
const files = readdirSync(folder).sort();
const raw = files.map((f) => readFileSync(join(folder, f), "utf8"));
const books = raw.map((r) => JSON.parse(r) as BookText);
const verse = (book: string, chapter: number, n: number) =>
  books[BOOKS.findIndex((b) => b.name === book)]?.chapters[chapter - 1]?.[n - 1];

describe("the Bible text (CHU-22)", () => {
  it("has 66 books, 1,189 chapters and 31,102 verses, none of them empty", () => {
    expect(files).toEqual(BOOKS.map((_, i) => `${String(i + 1).padStart(2, "0")}.json`));
    expect(books.map((b) => b.chapters.length)).toEqual(BOOKS.map((b) => b.chapters));
    expect(books.flatMap((b) => b.chapters)).toHaveLength(1189);
    const verses = books.flatMap((b) => b.chapters.flat());
    expect(verses).toHaveLength(31_102);
    expect(verses.every((v) => /^[A-Z(][A-Za-z ,.;:!?'()-]+$/.test(v) && v === v.trim())).toBe(
      true,
    );
  });

  it("is word for word the text that was compared", () => {
    expect(createHash("sha256").update(raw.join("")).digest("hex")).toBe(
      "59c7f0afa744556e479819275e576efffe732f126b2e32eed9d722565c33b2be",
    );
  });

  it("has the verses people know, and the settled spellings", () => {
    expect(verse("Genesis", 1, 1)).toBe("In the beginning God created the heaven and the earth.");
    expect(verse("John", 3, 16)).toMatch(/^For God so loved the world, that he gave his only/);
    expect(verse("John", 11, 35)).toBe("Jesus wept.");
    expect(verse("Revelation", 22, 21)).toMatch(/Amen\.$/);
    expect(verse("Malachi", 3, 2)).toContain("fullers' soap");
    expect(verse("Romans", 9, 9)).toContain("Sarah shall have a son");
    expect(verse("Matthew", 5, 3)).toContain("theirs is the kingdom");
  });

  it("keeps the headings of the Psalms apart from their first verse", () => {
    const { headings = {}, chapters } = books[18] as BookText;
    expect(Object.keys(headings)).toHaveLength(116);
    expect(headings["100"]).toBe("A Psalm of praise.");
    expect(chapters[99]?.[0]).toBe("Make a joyful noise unto the LORD, all ye lands.");
    expect(headings["119"]).toBeUndefined();
  });
});

describe("finding a passage", () => {
  const read = (text: string) => {
    const p = readPassage(text);
    return p && passageName(p);
  };

  it("reads what people type", () => {
    expect(read("John 3:16")).toBe("John 3:16");
    expect(read("john 3 : 16")).toBe("John 3:16");
    expect(read("ps 23")).toBe("Psalm 23");
    expect(read("Psalms 100:1-3")).toBe("Psalm 100:1-3");
    expect(read("Luke 2:1–20")).toBe("Luke 2:1-20");
    expect(read("1 cor 13:4-7")).toBe("1 Corinthians 13:4-7");
    expect(read("1cor 13")).toBe("1 Corinthians 13");
    expect(read("First John 4:8")).toBe("1 John 4:8");
    expect(read("II Tim. 3.16")).toBe("2 Timothy 3:16");
    expect(read("Song of Songs 2")).toBe("Song of Solomon 2");
    expect(read("Isaiah")).toBe("Isaiah 1");
    expect(read("Jude 3")).toBe("Jude 1:3");
    expect(read("John 3:16-2")).toBe("John 3:16");
  });

  it("leaves words to the search", () => {
    for (const words of [
      "joyful noise",
      "am",
      "is",
      "love",
      "John 22",
      "Psalm 151",
      "",
      "3:16",
      "Jude 0",
    ])
      expect(read(words)).toBeNull();
  });

  it("reads back every name it writes", () => {
    BOOKS.forEach((_, i) => {
      const at = { book: i + 1, chapter: 1, from: 2, to: 4 };
      expect(readPassage(passageName(at))).toEqual(at);
      expect(readPassage(chapterName(i + 1, 1))).toEqual({ book: i + 1, chapter: 1 });
    });
  });

  it("goes on across books and stops at both ends", () => {
    expect(nextChapter({ book: 1, chapter: 50 }, 1)).toEqual({ book: 2, chapter: 1 });
    expect(nextChapter({ book: 40, chapter: 1 }, -1)).toEqual({ book: 39, chapter: 4 });
    expect(nextChapter({ book: 1, chapter: 1 }, -1)).toBeNull();
    expect(nextChapter({ book: 66, chapter: 22 }, 1)).toBeNull();
  });

  it("chooses verses by pressing them", () => {
    const at = { book: 19, chapter: 100 };
    const one = pressVerse(at, 3);
    expect(one).toEqual({ ...at, from: 3 });
    expect(pressVerse(one, 1)).toEqual({ ...at, from: 1, to: 3 });
    expect(pressVerse(one, 3)).toEqual(at);
    // With several chosen, the next press starts again.
    expect(pressVerse({ ...at, from: 1, to: 3 }, 5)).toEqual({ ...at, from: 5 });
  });

  it("writes a passage for a message", () => {
    expect(quote({ book: 43, chapter: 11, from: 35 }, books[42]?.chapters[10] ?? [])).toBe(
      "Jesus wept.\nJohn 11:35 (KJV)",
    );
  });
});

describe("searching", () => {
  const names = (text: string) =>
    searchBible(books, text).found.map((f) =>
      passageName({ book: f.book, chapter: f.chapter, from: f.verse }),
    );

  it("finds exact words first, in the order of the Bible", () => {
    expect(names("joyful noise")[0]).toBe("Psalm 66:1");
    // Then the verses with both words apart: "...remembered the word of Jesus ... and wept".
    expect(names("Jesus wept")).toEqual(["John 11:35", "Matthew 26:75", "Mark 14:72"]);
    expect(names("noise joyful").length).toBe(names("joyful noise").length);
  });

  it("does not mind hyphens, apostrophes and capitals", () => {
    expect(names("BETHEL")[0]).toBe("Genesis 12:8");
    expect(names("beth-el")).toEqual(names("bethel"));
    expect(names("fullers soap")).toEqual(["Malachi 3:2"]);
  });

  it("counts everything and shows the first ones", () => {
    const { total, found } = searchBible(books, "love");
    expect(total).toBeGreaterThan(300);
    expect(found).toHaveLength(50);
    expect(searchBible(books, "a").total).toBe(0);
    expect(searchBible(books, "smartphone").total).toBe(0);
  });
});
