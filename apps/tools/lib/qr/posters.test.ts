import { beforeAll, describe, expect, it } from "vitest";
import { posterBoxes, posterLookList, posterLooks } from "@/content/posters";
import { qrKindList } from "@/content/qr";
import { CODE_SPOT, type Page, type Picture } from "../draw/page";
import { bounds } from "../draw/path";
import { pagesToPdf } from "../draw/pdf";
import { faults, fontsFromDisk, readPdf } from "../draw/testing";
import { letterReport } from "../draw/text";
import { type CodeLook } from "./code";
import { printedSquare, SMALLEST_SQUARE } from "./check";
import { type QrDraft, qrDraft } from "./draft";
import { followContent, posterTexts, type PosterTexts, textsOf } from "./poster-words";
import { cardPage, cardsPage, type Poster, posterPage } from "./posters";

beforeAll(fontsFromDisk);

const logo: Picture = {
  width: 300,
  height: 100,
  source: null as unknown as CanvasImageSource,
  pixels: () => new Uint8ClampedArray(300 * 100 * 4).fill(90),
};
const code = (over: Partial<CodeLook> = {}): CodeLook => ({
  text: "https://wa.me/231770000123",
  color: "#14532d",
  ground: "#ffffff",
  logo,
  logoSize: "medium",
  ...over,
});
const draft = (part: Partial<QrDraft>) => ({ ...qrDraft(undefined), ...part });
const chat = draft({ kind: "whatsapp", number: "0770 000 123" });

const usual: PosterTexts = { ...posterTexts(chat), business: "Palava Corner" };

/** Short, long and odd texts for every box (TOOL-19). */
const cases: Record<string, PosterTexts> = {
  usual,
  short: {
    business: "A",
    words: "Hi",
    help: "Scan",
    line: "1",
    step1: "a",
    step2: "b",
    step3: "c",
    big: "Go",
  },
  long: Object.fromEntries(
    Object.entries(posterBoxes).map(([box, { longest }]) => [
      box,
      "Mandingo Kpelle Restaurant and Catering Service of Gbarnga City "
        .repeat(4)
        .slice(0, longest)
        .trim(),
    ]),
  ) as PosterTexts,
  odd: Object.fromEntries(
    Object.entries(posterBoxes).map(([box, { longest }]) => [box, "W".repeat(longest)]),
  ) as PosterTexts,
  none: Object.fromEntries(Object.keys(posterBoxes).map((box) => [box, ""])) as PosterTexts,
};

const codeOf = (page: Page) => page.spots.find((spot) => spot.from === CODE_SPOT);

/** Texts that run into the code, and codes that leave the page. */
function codeFaults(page: Page): string[] {
  const found: string[] = [];
  for (const spot of page.spots.filter((s) => s.from === CODE_SPOT)) {
    if (spot.x < 0 || spot.y < 0 || spot.x + spot.w > page.w || spot.y + spot.h > page.h)
      found.push("the code leaves the page");
    for (const item of page.items) {
      if (item.kind !== "text") continue;
      const { x, y } = item;
      const [w, size] = [item.shaped.width, item.style.size];
      const place = item.turned
        ? { x: x - size * 0.6, y: y - w, w: size * 0.6, h: w }
        : { x, y: y - size * 0.6, w, h: size * 0.6 };
      const across = Math.min(place.x + place.w, spot.x + spot.w) - Math.max(place.x, spot.x);
      const down = Math.min(place.y + place.h, spot.y + spot.h) - Math.max(place.y, spot.y);
      if (across > 0.5 && down > 0.5) found.push(`"${item.text}" runs into the code`);
    }
  }
  return found;
}

describe("posters and table cards (TOOL-19)", () => {
  for (const look of posterLookList)
    it(`${posterLooks[look]}: nothing is cut off or overlaps, whatever is typed`, () => {
      for (const [name, texts] of Object.entries(cases))
        for (const [with_, picture, photo] of [
          ["logo and photo", logo, logo],
          ["nothing", null, null],
        ] as const) {
          const poster: Poster = { look, code: code({ logo: picture }), photo, texts };
          const where = `${look}, ${name} texts, ${with_}`;
          for (const page of [
            posterPage(poster, true, letterReport()),
            cardPage(poster, true, letterReport()),
            cardsPage(poster, true, letterReport()),
          ]) {
            expect(faults(page), where).toEqual([]);
            expect(codeFaults(page), where).toEqual([]);
          }
          // 260 of 794 is 68 mm on paper and 34 mm on a card: easy to scan from a table.
          const size = codeOf(posterPage(poster, true, letterReport()))?.w ?? 0;
          expect(size, where).toBeGreaterThan(name === "usual" ? 320 : 235);
          const card = codeOf(cardPage(poster, true, letterReport()))?.w ?? 0;
          expect(card, where).toBeGreaterThan(name === "usual" ? 160 : 115);
        }
    });

  it("shows every text once, and each one can be changed (TOOL-18)", () => {
    for (const look of posterLookList)
      for (const card of [false, true]) {
        const texts = { ...posterTexts(chat), business: "Palava Corner" };
        const poster: Poster = { look, code: code(), photo: null, texts };
        const page = (card ? cardPage : posterPage)(poster, true, letterReport());
        const words = page.items.flatMap((item) => (item.kind === "text" ? [item] : []));
        const open = new Set(words.map((w) => w.from).filter((from) => !from.startsWith("fixed:")));
        expect([...open].sort(), look).toEqual([...textsOf(look, card)].sort());
        for (const box of open) {
          const joined = words
            .filter((w) => w.from === box)
            .map((w) => w.text.trim())
            .join(" ");
          expect(joined, `${look} ${box}`).toBe(texts[box as keyof PosterTexts]);
        }
        const fixed = words.filter((w) => w.from.startsWith("fixed:")).map((w) => w.from);
        for (const from of fixed)
          expect(["fixed:corex", "fixed:number", "fixed:between"]).toContain(from);
        expect(fixed.filter((from) => from === "fixed:corex")).toHaveLength(1);
      }
  });

  it("looks the same with and without the Corex line (TOOL-22)", () => {
    for (const look of posterLookList) {
      const poster: Poster = { look, code: code(), photo: null, texts: usual };
      const [plain, marked] = [false, true].map((mark) => posterPage(poster, mark, letterReport()));
      const others = marked?.items.filter((i) => i.kind !== "text" || i.from !== "fixed:corex");
      expect(others).toEqual(plain?.items);
      expect(marked?.items.length).toBe((plain?.items.length ?? 0) + 1);
    }
  });

  it("keeps the code dark on a light box in every look", () => {
    for (const look of posterLookList)
      for (const ground of ["#ffffff", "#fdf6e3"]) {
        const poster: Poster = { look, code: code({ ground }), photo: null, texts: usual };
        const page = posterPage(poster, true, letterReport());
        const spot = codeOf(page);
        const under = page.items.filter((item) => {
          if (item.kind !== "fill" || !spot) return false;
          const b = bounds(item.path);
          return Math.abs(b.x - spot.x) < 0.01 && Math.abs(b.w - spot.w) < 0.01;
        });
        const [box] = under;
        expect(box?.kind === "fill" && box.color, look).toBe(look === "half" ? "#ffffff" : ground);
      }
  });

  it("puts four equal cards on one A4 page, and the PDF has real text", async () => {
    const poster: Poster = { look: "framed", code: code(), photo: null, texts: usual };
    const page = cardsPage(poster, true, letterReport());
    expect(page.spots.filter((s) => s.from === CODE_SPOT)).toHaveLength(4);
    const file = await pagesToPdf([page], { title: "Cards", made: new Date(0) });
    const { pages } = await readPdf(file);
    expect(pages).toHaveLength(1);
    expect(pages[0]?.items.filter((item) => item.text.includes("Palava Corner"))).toHaveLength(4);
    expect(pages[0]?.items.filter((item) => item.text.startsWith("Made with"))).toHaveLength(4);
    expect(file.length).toBeLessThan(80_000);
  });

  it("has first words for every kind of code", () => {
    for (const kind of qrKindList) {
      const texts = posterTexts(draft({ kind }));
      for (const box of ["words", "help", "step1", "step2", "step3", "big"] as const)
        expect(texts[box], `${kind} ${box}`).not.toBe("");
    }
    expect(posterTexts(chat).line).toBe("WhatsApp +231 77 000 0123");
    const long = `shop.example/${"menu".repeat(20)}`;
    expect(posterTexts(draft({ url: long })).line).toBe("shop.example");
    const own = posterTexts({ ...chat, texts: { line: "", help: "Try it" } });
    expect([own.line, own.help, own.step1]).toEqual(["", "Try it", "Open your camera"]);
  });

  it("never leaves an old number next to a new code", () => {
    const own = {
      ...chat,
      words: "Order on WhatsApp",
      texts: { line: "Ask Mary, 0770 000 123", help: "Tap to chat", business: "Palava Corner" },
    };
    const number = followContent(own, { ...own, number: "0886 111 222" });
    expect(number.texts).toEqual({ help: "Tap to chat", business: "Palava Corner" });
    expect(posterTexts(number).line).toBe("WhatsApp +231 88 611 1222");
    const wifi = followContent(own, { ...own, kind: "wifi", wifiName: "Palava" });
    expect(wifi.texts).toEqual({ business: "Palava Corner" });
    expect([posterTexts(wifi).words, posterTexts(wifi).line]).toEqual([
      "Join our Wi-Fi",
      "Wi-Fi: Palava",
    ]);
    // A color changes nothing, and a text that was left out stays out.
    expect(followContent(own, { ...own, color: "#14532d" }).texts).toBe(own.texts);
    const out = { ...chat, texts: { line: "" } };
    expect(followContent(out, { ...out, number: "0886 111 222" }).texts).toEqual({ line: "" });
  });

  it("knows how fine the squares get on paper", () => {
    const square = (text: string, card: boolean) => {
      const own = code({ text });
      const poster: Poster = { look: "photo", code: own, photo: null, texts: usual };
      return printedSquare((card ? cardPage : posterPage)(poster, true, letterReport()), own);
    };
    expect(square("https://wa.me/231770000123", true)).toBeGreaterThan(SMALLEST_SQUARE);
    expect(square("a".repeat(400), true)).toBeLessThan(SMALLEST_SQUARE);
    expect(square("a".repeat(400), false)).toBeGreaterThan(SMALLEST_SQUARE);
  });

  it("names the signs it cannot print", () => {
    const report = letterReport();
    posterPage(
      { look: "framed", code: code(), photo: null, texts: { ...usual, business: "Mama 🍲" } },
      true,
      report,
    );
    expect([...report.missing]).toEqual(["🍲"]);
  });
});
