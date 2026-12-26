import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cvHeadList, cvLetterList } from "@/content/cv-looks";
import { cvLookList } from "@/content/cv-steps";
import { type Cv, linesOf, readCv, shownSections, titleOf } from "./draft";
import { comfort, cvSamples, mary } from "./samples";
import { cvWord } from "./word";

const made = new Date(2026, 11, 28, 9, 30, 10);

/** Reads a ZIP the way other programs do: from the list at its end. */
function unzip(file: Uint8Array): Map<string, string> {
  const data = Buffer.from(file);
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  const files = new Map<string, string>();
  let at = data.readUInt32LE(end + 16);
  for (let n = data.readUInt16LE(end + 10); n > 0; n--) {
    expect(data.readUInt32LE(at)).toBe(0x02014b50);
    const [sum, packed, size] = [16, 20, 24].map((from) => data.readUInt32LE(at + from));
    const long = data.readUInt16LE(at + 28);
    const name = data.toString("utf8", at + 46, at + 46 + long);
    const start = data.readUInt32LE(at + 42);
    expect(data.readUInt32LE(start)).toBe(0x04034b50);
    expect(data.toString("utf8", start + 30, start + 30 + long)).toBe(name);
    const text = data.subarray(start + 30 + long, start + 30 + long + (size ?? 0));
    expect([packed, crc32(text)]).toEqual([size, sum]);
    files.set(name, text.toString("utf8"));
    at += 46 + long;
  }
  expect(at).toBe(end);
  return files;
}

const parse = (xml = "") => {
  const page = new DOMParser().parseFromString(xml, "application/xml");
  expect(page.querySelector("parsererror"), xml.slice(0, 200)).toBeNull();
  return page;
};
const paragraphsOf = (files: Map<string, string>, part = "word/document.xml") =>
  [...parse(files.get(part)).getElementsByTagName("w:p")].map((p) => ({
    style: p.getElementsByTagName("w:pStyle")[0]?.getAttribute("w:val"),
    text: [...p.querySelectorAll("*")]
      .map((one) => (one.tagName === "w:tab" ? "\t" : one.tagName === "w:t" ? one.textContent : ""))
      .join(""),
  }));
const bare = (text: string) => text.replace(/\s+/g, "");

/** All words of a CV in the order of the paper. */
function words(cv: Cv): string[] {
  const all = [cv.name, cv.role, cv.phone, cv.email, cv.place, cv.link];
  for (const part of shownSections(cv)) {
    all.push(titleOf(cv, part));
    const value = cv[part];
    if (typeof value === "string") {
      all.push(...(part === "summary" ? [value] : linesOf(value)));
      continue;
    }
    for (const entry of value)
      if ("did" in entry) all.push(entry.job, entry.from, entry.place, ...linesOf(entry.did));
      else all.push(...Object.values(entry));
  }
  return all.map(bare).filter(Boolean);
}

describe("the Word file (TOOL-20)", () => {
  it.each(Object.entries(cvSamples))("%s texts: every word, in order", (_, cv) => {
    const files = unzip(cvWord(cv, true, made));
    const text = bare(
      paragraphsOf(files)
        .map((p) => p.text)
        .join(""),
    ).toLowerCase();
    let at = 0;
    for (const word of words(cv)) {
      const found = text.indexOf(word.toLowerCase(), at);
      expect(found, `${word} after ${text.slice(Math.max(0, at - 30), at)}`).toBeGreaterThan(-1);
      at = found;
    }
  });

  it("has real headings, lists and dates at the right", () => {
    const list = paragraphsOf(unzip(cvWord(mary, true, made)));
    expect(list.slice(0, 5)).toEqual([
      { style: "Title", text: "Mary Doe" },
      { style: "Subtitle", text: "Accounts Clerk" },
      { style: "Contact", text: "+231 77 000 0142  |  mary.doe@mail.example  |  Sinkor, Monrovia" },
      { style: "Heading1", text: "Summary" },
      { style: "Normal", text: mary.summary },
    ]);
    expect(list).toContainEqual({ style: "Heading2", text: "Accounts Clerk\tMarch 2023 to today" });
    expect(list).toContainEqual({
      style: "ListBullet",
      text: "Record 60 to 80 sales a day in US and Liberian dollars",
    });
    expect(list).toContainEqual({ style: "Entry", text: "WASSCE, Riverside High School\t2018" });
  });

  it("uses only styles and parts that are in the file, in every look", () => {
    for (const look of cvLookList)
      for (const heads of [null, ...cvHeadList]) {
        const letters = cvLetterList[heads ? cvHeadList.indexOf(heads) % 3 : 0] ?? null;
        const cv = { ...comfort, style: { ...comfort.style, look, heads, letters } };
        const files = unzip(cvWord(cv, true, made));
        const known = [...parse(files.get("word/styles.xml")).getElementsByTagName("w:style")].map(
          (s) => s.getAttribute("w:styleId"),
        );
        for (const { style } of paragraphsOf(files)) expect(known).toContain(style);
        const parts = [
          ...parse(files.get("[Content_Types].xml")).getElementsByTagName("Override"),
        ].map((one) => one.getAttribute("PartName")?.slice(1) ?? "");
        for (const part of parts) expect([...files.keys()]).toContain(part);
        for (const xml of files.values()) parse(xml);
      }
  });

  it("names Corex at the foot without an account, and nowhere with one (TOOL-22)", () => {
    const free = unzip(cvWord(mary, true, made));
    expect(paragraphsOf(free, "word/footer1.xml")).toEqual([
      { style: "Footer", text: "Made with Corex Tools, tools.corexlr.com" },
    ]);
    const own = unzip(cvWord(mary, false, made));
    expect([...own.keys()].join()).not.toContain("footer");
    expect([...own.values()].join()).not.toMatch(/corex|footerReference/i);
  });

  it("keeps signs of every language, and leaves out what would break the file", () => {
    const cv = readCv({ name: 'Kpɛlɛ <b>& "Ŋaŋa" 😀\u0000\u0008\ud800', skills: "a ]]> b" });
    const files = unzip(cvWord(cv, false, made));
    const [name] = paragraphsOf(files);
    expect(name?.text).toBe('Kpɛlɛ <b>& "Ŋaŋa" 😀');
    expect(parse(files.get("docProps/core.xml")).documentElement.textContent).toContain(
      'CV of Kpɛlɛ <b>& "Ŋaŋa" 😀',
    );
  });

  it("puts three numbers below the name in the look that shows them", () => {
    const numbers = [
      { number: "38", about: "people in my team" },
      { number: "", about: "" },
      { number: "", about: "" },
    ];
    const cv = { ...comfort, numbers };
    const text = (one: Cv) => paragraphsOf(unzip(cvWord(one, false, made))).map((p) => p.text);
    expect(text(cv)).not.toContain("38 people in my team");
    const shown = text({ ...cv, style: { ...cv.style, look: "results-first" } });
    expect(shown.indexOf("38 people in my team")).toBe(3);
  });
});
