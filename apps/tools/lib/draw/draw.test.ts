import { beforeAll, describe, expect, it } from "vitest";
import { contrastRatio, darkEnough, inkOn, mix, readColor } from "./color";
import { problems, ToolError } from "../errors";
import { prepare } from "./drawing";
import { fontOf } from "./fonts";
import {
  type Block,
  box,
  fit,
  flow,
  type Piece,
  picture,
  rich,
  row,
  rule,
  Sheet,
  stack,
  text,
} from "./layout";
import { drawMark, MARK_ROOM } from "./mark";
import { pictureType, savedPicture } from "./open-picture";
import { A4, type Page, type Picture } from "./page";
import { bounds, circle, place, roundRect } from "./path";
import { pagesToPdf } from "./pdf";
import { pageToSvg } from "./svg";
import { faults, fontsFromDisk, readPdf } from "./testing";
import { breakLines, cleanText, letterReport, shape, type TextStyle } from "./text";

const body: TextStyle = { face: "sans-400", size: 14, color: "#1b1b1f" };
const made = new Date("2026-12-28T10:00:00Z");

beforeAll(fontsFromDisk);

describe("letters", () => {
  it("knows shapes and widths as other programs do", () => {
    const font = fontOf("sans-400");
    const glyph = font?.glyphOf(72) ?? 0;
    // "H" is as tall as the capitals of its font and stands on the line.
    expect(bounds(font?.outline(glyph) ?? [])).toMatchObject({ y: 0, h: font?.capHeight });
    // A letter with an accent is made of two shapes.
    const accent = bounds(font?.outline(font.glyphOf("É".charCodeAt(0)) ?? 0) ?? []);
    expect(accent.h).toBeGreaterThan(font?.capHeight ?? 0);
  });

  it("moves pairs like To closer, and gives numbers one width when asked", () => {
    const report = letterReport();
    const width = (value: string, more = {}) => shape(value, { ...body, ...more }, report).width;
    expect(width("To")).toBeLessThan(width("T") + width("o") - 0.5);
    expect(width("111", { tab: true })).toBeCloseTo(width("888", { tab: true }));
    expect(width("111")).toBeLessThan(width("888"));
    expect(width("ab", { track: 0.1 })).toBeCloseTo(width("ab") + 1.4);
  });

  it("draws the letters of Liberian languages in every style, and names what it cannot", () => {
    for (const face of ["sans-400", "display-800", "serif-700"] as const) {
      const report = letterReport();
      const line = shape("Kpɛlɛ, Ŋaa, ɓa, Ɔɖɔ", { ...body, face }, report);
      expect([...report.missing, ...report.wanted]).toEqual([]);
      expect(line.runs.flatMap((run) => run.chars).join("")).toBe("Kpɛlɛ, Ŋaa, ɓa, Ɔɖɔ");
    }
    const report = letterReport();
    shape("Sale 🎉 ꕙꔤ", body, report);
    expect([...report.missing]).toEqual(["🎉", "ꕙ", "ꔤ"]);
  });

  it("cleans signs that nobody sees", () => {
    expect(cleanText("a\tb\u200bc\u00a0d\r\ne\u202ef")).toBe("a bc d\nef");
    expect(cleanText("Cafe\u0301")).toBe("Café");
  });
});

describe("lines", () => {
  const lines = (value: string, width: number) =>
    breakLines([{ text: value, style: body, from: "x" }], width, letterReport()).map((line) =>
      line.parts.map((part) => part.text).join(""),
    );

  it("breaks between words and never loses one", () => {
    const sentence = "Uniforms are ready for fitting from 4 January. Pay at the shop.";
    for (const width of [70, 90, 150, 280, 1000]) {
      const found = lines(sentence, width);
      expect(found.join(" ").replace(/\s+/g, " ")).toBe(sentence);
    }
    expect(lines("one\n\ntwo", 500)).toEqual(["one", "", "two"]);
  });

  it("breaks an address that is too long, after a sign where it can", () => {
    const address = "https://corexlr.com/hub/tuition-and-arrears-tracker";
    const found = lines(address, 160);
    expect(found.join("")).toBe(address);
    expect(found.length).toBeGreaterThan(1);
    expect(found[0]).toMatch(/[/.\-]$/);
    for (const line of found) expect(shape(line, body, letterReport()).width).toBeLessThan(160.1);
  });

  it("always ends, also when there is no room at all", () => {
    expect(lines("abc", 0)).toEqual(["a", "b", "c"]);
  });
});

describe("blocks", () => {
  const word = (value: string, from = "x") => text(value, { ...body, from });

  it("leaves out what is empty", () => {
    expect(word("  ")).toBeNull();
    expect(stack(4, null, word(""))).toBeNull();
    expect(row([{ block: null, w: 10 }])).toBeNull();
    expect(box(null, { pad: 4 })).toBeNull();
  });

  it("shares the width of a row", () => {
    const sheet = new Sheet(400, 100, letterReport());
    const line = row(
      [
        { block: word("Total"), w: { fr: 1 } },
        { block: word("US$5.00"), w: "auto" },
      ],
      { gap: 10 },
    );
    sheet.put(line, 0, 0, 400);
    const last = sheet.page().items.at(-1);
    if (last?.kind !== "text") throw new Error("no text");
    expect(last.x + last.shaped.width).toBeCloseTo(400);
  });

  it("goes on over pages, keeps titles with their text and repeats the head", () => {
    const report = letterReport();
    const sheets: Sheet[] = [];
    const sheet = (n: number) => (sheets[n] ??= new Sheet(300, 200, report));
    const head = word("HEAD", "head");
    const pieces: Piece[] = [
      { block: head, keep: true },
      ...Array.from({ length: 20 }, (_, i) => ({ block: word(`row ${i}`), head, gap: 2 })),
      { block: word("last"), head, gap: 2, keep: true },
      { block: word("total") },
    ];
    const { pages } = flow(pieces, () => ({ x: 10, y: 10, w: 280, bottom: 190 }), sheet);
    expect(pages).toBe(4);
    const words = sheets.map((s) =>
      s.page().items.flatMap((item) => (item.kind === "text" ? [item.text] : [])),
    );
    for (const page of words) expect(page[0]).toBe("HEAD");
    expect(words.flat().filter((w) => w !== "HEAD")).toEqual([
      ...Array.from({ length: 20 }, (_, i) => `row ${i}`),
      "last",
      "total",
    ]);
    expect(words.at(-1)).toContain("last");
    for (const s of sheets) expect(faults(s.page())).toEqual([]);
  });

  it("leaves room for the head of the table on a later page", () => {
    const block = (height: number): Block => ({
      natural: () => 9,
      height: () => height,
      draw: () => undefined,
    });
    const frame = () => ({ x: 0, y: 10, w: 100, bottom: 190 });
    const sheet = () => new Sheet(100, 200, letterReport());
    const row = { block: block(170), head: block(30) };
    // 170 and the head do not fit on one page together: the row then stays below the first.
    for (const height of [100, 120, 140]) {
      const { end } = flow(
        [{ block: block(60) }, { block: block(height), head: block(30) }],
        frame,
        sheet,
      );
      expect(end).toBeLessThanOrEqual(190);
    }
    expect(flow([{ block: block(100) }, { ...row, block: block(150) }], frame, sheet)).toEqual({
      pages: 2,
      end: 190,
    });
  });
});

describe("colors (TOOL-23)", () => {
  it("makes a color darker until it can be read, and leaves the others alone", () => {
    expect(darkEnough("#14532d", 4.5)).toBe("#14532d");
    for (const color of ["#ffeb3b", "#ffffff", "#ff9900", "#00e5ff"]) {
      const dark = darkEnough(color, 4.5);
      expect(contrastRatio(dark, "#ffffff"), color).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(dark, "#ffffff"), color).toBeLessThan(4.8);
    }
  });
  it("reads what people type", () => {
    expect(readColor(" #0B6A67 ")).toBe("#0b6a67");
    expect(readColor("abc")).toBe("#aabbcc");
    expect(readColor("red; }")).toBeNull();
    expect(mix("#000000", 50)).toBe("#808080");
    expect([inkOn("#14532d"), inkOn("#f2c94c")]).toEqual(["#ffffff", "#1b1b1f"]);
  });
});

function sample(): Page {
  const sheet = new Sheet(A4.w, A4.h, letterReport());
  const logo: Picture = {
    width: 2,
    height: 2,
    source: {} as CanvasImageSource,
    pixels: () =>
      new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 9, 9, 9, 255]),
  };
  sheet.put(
    stack(
      12,
      box(text("Two & <three> ɛɔ", { ...body, face: "display-800", size: 40, from: "title" }), {
        pad: 12,
        fill: "#e6f2f1",
        radius: 9,
      }),
      picture(logo, 60, 60, { radius: 30 }),
      rule("#1b1b1f"),
      rich(
        [
          { text: "Diploma in Accounting,", from: "a", face: "sans-700" },
          { text: " Harbor Technical College. AVATAR To Wa", from: "b" },
        ],
        body,
      ),
      text("1,234.50", { ...body, tab: true, align: "right", from: "fixed:total" }),
      text("Serif words", { ...body, face: "serif-400", size: 20, track: 0.05, from: "c" }),
    ),
    60,
    60,
    400,
  );
  sheet.stroke(circle(500, 500, 40), "#ff5a12", 3, { dash: [6, 4], round: true });
  const page = sheet.page();
  const side = shape("Along the side", { ...body, size: 30 }, letterReport());
  page.items.push({
    kind: "text",
    x: 700,
    y: 900,
    text: "Along the side",
    shaped: side,
    style: { ...body, size: 30 },
    turned: true,
    from: "side",
  });
  return page;
}

describe("a PDF of our own", () => {
  it("is read by another program: size, words, places and details", async () => {
    const page = sample();
    const file = await pagesToPdf([page, page], { title: "Invoice ɛ 0024", made });
    const { pages, info } = await readPdf(file);
    expect(pages).toHaveLength(2);
    expect(pages[0]?.w).toBeCloseTo(A4.w, 1);
    expect(info).toMatchObject({ Title: "Invoice ɛ 0024", CreationDate: "D:20261228100000Z" });
    const words = pages[0]?.text.replace(/\s+/g, " ");
    expect(words).toContain("Two & <three> ɛɔ");
    expect(words).toContain("Diploma in Accounting, Harbor Technical College. AVATAR To Wa");
    expect(words).toContain("1,234.50");
    // Every line stands where the preview has it, and is as wide.
    const drawn = page.items.flatMap((i) => (i.kind === "text" && !i.turned ? [i] : []));
    for (const line of drawn.filter((l) => l.shaped.runs.length === 1 && !l.text.startsWith(" "))) {
      const found = pages[0]?.items.filter((i) => Math.abs(i.y - line.y) < 0.2) ?? [];
      expect(Math.min(...found.map((i) => Math.abs(i.x - line.x))), line.text).toBeLessThan(0.2);
    }
    expect(file.length).toBeLessThan(40_000);
  });

  it("holds a photo as it came, and a see-through logo with its mask", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const photo: Picture = { width: 1, height: 1, source: {} as CanvasImageSource, jpeg };
    const sheet = new Sheet(100, 100, letterReport());
    sheet.put(picture(photo, 50, 50), 0, 0, 50);
    const raw = Buffer.from(await pagesToPdf([sheet.page(), sample()], { title: "x", made }));
    expect(raw.includes(Buffer.from(jpeg))).toBe(true);
    expect(raw.toString("latin1")).toContain("/SMask");
  });
});

describe("an SVG", () => {
  it("is well formed, holds no text and no script, whatever was typed", () => {
    const svg = pageToSvg(sample(), `<script>alert("1")</script>`, ["data:image/png;base64,AA"]);
    const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(parsed.querySelector("parsererror")).toBeNull();
    expect(parsed.querySelectorAll("script, text, foreignObject")).toHaveLength(0);
    expect(parsed.querySelector("title")?.textContent).toContain("alert");
    expect(parsed.querySelectorAll("image")).toHaveLength(1);
  });
});

it("moves and scales shapes", () => {
  expect(bounds(place(roundRect(0, 0, 10, 20, 3), 5, 5, 2))).toEqual({ x: 5, y: 5, w: 20, h: 40 });
});

describe("drawing", () => {
  it("draws twice when letters are missing, and names what no font has", async () => {
    const drawing = await prepare((report) => {
      const sheet = new Sheet(200, 100, report);
      sheet.put(text("Hi 🎉", { ...body, from: "a" }), 0, 0, 200);
      drawMark(sheet);
      return [sheet.page()];
    });
    expect(drawing.missing).toEqual(["🎉"]);
    // The Corex line stays inside the room that every page keeps free (TOOL-22).
    const line = drawing.pages[0]?.spots.at(-1);
    expect(line?.from).toBe("fixed:corex");
    expect(line?.y).toBeGreaterThan(100 - MARK_ROOM);
  });
});

describe("a picture from outside (TOOL-09)", () => {
  const head = (value: string) => new Uint8Array(Buffer.from(value, "latin1"));
  it("is known by its first bytes, never by its name", () => {
    expect(pictureType(head("\x89PNG\r\n"))).toBe("image/png");
    expect(pictureType(head("\xff\xd8\xff\xe0"))).toBe("image/jpeg");
    expect(pictureType(head('<?xml version="1.0"?><!-- a --><svg width="1">'))).toBe(
      "image/svg+xml",
    );
    expect(pictureType(head("<html><script>"))).toBeNull();
    expect(pictureType(head("MZ this is a program"))).toBeNull();
    expect(pictureType(new Uint8Array())).toBeNull();
  });
  it("comes back from storage only as a PNG or JPEG", () => {
    const good = { name: "a", data: "data:image/png;base64,iVBORw==", width: 1, height: 1 };
    expect(savedPicture.safeParse(good).success).toBe(true);
    for (const data of [
      "https://example.com/a.png",
      "data:image/svg+xml;base64,AAAA",
      "data:text/html;base64,AAAA",
      'data:image/png;base64,AA" onerror="x',
    ])
      expect(savedPicture.safeParse({ ...good, data }).success, data).toBe(false);
  });
});

it("every problem says what to do next (TOOL-07)", () => {
  for (const [code, words] of Object.entries(problems)) {
    expect(words, code).toMatch(/Choose|Try|Check|Close|Tap/i);
    expect(new ToolError(code as keyof typeof problems).message).toBe(words);
  }
});

describe("titles of any length", () => {
  it("get smaller instead of losing words, and leave no word alone", () => {
    const style = { face: "display-800", size: 78, color: "#000000", lead: 1, from: "t" } as const;
    const drawn = (value: string, lines: number, w = 680) => {
      const sheet = new Sheet(w, 900, letterReport());
      sheet.put(fit(value, { ...style, smallest: 12, lines, align: "center" }), 0, 0, w);
      expect(faults(sheet.page())).toEqual([]);
      return sheet.page().items.flatMap((item) => (item.kind === "text" ? [item] : []));
    };
    expect(drawn("Scan to chat with us", 3).map((t) => t.text)).toEqual([
      "Scan to",
      "chat with us",
    ]);
    const long = drawn("Mandingo Restaurant and Catering Service of Gbarnga City", 2);
    expect(long).toHaveLength(2);
    expect(long[0]?.style.size).toBeLessThan(60);
    // One long word is not cut while it can be made smaller.
    expect(drawn("Internationalization", 1, 300)).toHaveLength(1);
  });
  it("keep a phone number in one piece", () => {
    const sheet = new Sheet(220, 200, letterReport());
    const style = { face: "sans-700", size: 22, color: "#000000", from: "t" } as const;
    sheet.put(text("WhatsApp +231 77 000 0123", style), 0, 0, 220);
    expect(sheet.items.map((item) => (item.kind === "text" ? item.text : ""))).toEqual([
      "WhatsApp",
      "+231 77 000 0123",
    ]);
  });
});
