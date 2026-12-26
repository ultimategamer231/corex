import { PDFDict, PDFName, PDFString, StandardFonts } from "@cantoo/pdf-lib";
import { beforeAll, describe, expect, it } from "vitest";
import { fontsFromDisk, readPdf } from "../draw/testing";
import { buildPdf, type WantedPage, withLine } from "./build";
import { LINE, linePdf } from "./line";
import { deletePage, movePage, type OrderPage, pagesOf, remember, turnPage } from "./order";
import { readRanges, writeRanges } from "./ranges";
import { factsOf, readPdfFile } from "./read";
import { dict, lockedPdf, makePdf, signedPdf } from "./testing";

const made = new Date("2026-12-28T10:00:00Z");
const CREDIT = "Made with Corex Tools, tools.corexlr.com";
let line: Uint8Array;

beforeAll(async () => {
  fontsFromDisk();
  line = await linePdf();
});

async function build(
  files: Uint8Array[],
  wanted: WantedPage[],
  options: { line?: boolean; title?: string } = {},
) {
  const sources = await Promise.all(files.map((file) => readPdfFile(file)));
  const { bytes, lost } = await buildPdf(sources, wanted, {
    line: options.line ? line : null,
    title: options.title ?? "New file",
    made,
  });
  return { bytes, lost, read: await readPdf(bytes) };
}
const take = (...pages: number[]): WantedPage[] =>
  pages.map((page) => ({ file: 0, page, turn: 0 }));

/** Everything in a file, also what no page shows, unpacked. */
async function insides(bytes: Uint8Array) {
  const { context } = await readPdfFile(bytes);
  const { unpack } = await import("./copy");
  return context
    .enumerateIndirectObjects()
    .map(([, object]) => {
      const inside = unpack(object);
      return (
        object.toString().slice(0, 4000) + (inside ? new TextDecoder("latin1").decode(inside) : "")
      );
    })
    .join("\n");
}
describe("the list of pages", () => {
  const ids = (pages: OrderPage[]) => pages.map((page) => page.id).join(" ");
  const five = pagesOf(0, 5);

  it("moves a page to any place and never loses one (TOOL-17)", () => {
    expect(ids(movePage(five, "0-2", 0))).toBe("0-2 0-0 0-1 0-3 0-4");
    expect(ids(movePage(five, "0-0", 3))).toBe("0-1 0-2 0-3 0-0 0-4");
    expect(ids(movePage(five, "0-0", 99))).toBe("0-1 0-2 0-3 0-4 0-0");
    expect(movePage(five, "0-0", -1)).toBe(five);
    expect(movePage(five, "none", 2)).toBe(five);
  });

  it("turns, deletes and remembers", () => {
    const turned = turnPage(turnPage(turnPage(five, "0-1"), "0-1"), "0-1");
    expect(turned[1]?.turn).toBe(270);
    expect(turnPage(turned, "0-1")[1]?.turn).toBe(0);
    expect(ids(deletePage(five, "0-3"))).toBe("0-0 0-1 0-2 0-4");
    let past = remember<OrderPage>([], { pages: five, words: "first" });
    for (let i = 0; i < 60; i++) past = remember(past, { pages: five, words: `${i}` });
    expect(past).toHaveLength(50);
    expect(past.at(-1)?.words).toBe("59");
  });
});

describe("page numbers as people write them", () => {
  it.each([
    ["1-3, 5", [1, 2, 3, 5]],
    ["5,1 – 2", [1, 2, 5]],
    ["2 to 4 and 6", [2, 3, 4, 6]],
    ["4-2", [2, 3, 4]],
    ["3 3 3", [3]],
    ["", []],
  ])("%s", (text, pages) => expect(readRanges(text, 6)).toEqual(pages));

  it.each(["7", "0", "1-7", "a", "1--2", "-3", "2-"])("does not guess at %s", (text) =>
    expect(readRanges(text, 6)).toBeNull(),
  );

  it("writes them back short", () => {
    expect(writeRanges([5, 1, 2, 3])).toBe("1-3, 5");
    expect(writeRanges([1, 2])).toBe("1-2");
    expect(writeRanges([])).toBe("");
  });
});

describe("opening a file", () => {
  it("knows the size of each page as it is seen", async () => {
    const facts = factsOf(await readPdfFile(await makePdf({ pages: ["a", "b"], turn: 90 })));
    expect(facts).toEqual({
      pages: [
        { w: 842, h: 595 },
        { w: 842, h: 595 },
      ],
      signed: false,
    });
  });

  it.each([true, false])(
    "says that a file is locked, with a password or against changes",
    async (packed) => {
      await expect(readPdfFile(await lockedPdf("secret"))).rejects.toMatchObject({
        code: "pdf-locked",
      });
      const open = await makePdf({
        pages: ["Look only"],
        packed,
        more: (pdf) => pdf.encrypt({ ownerPassword: "owner", permissions: {} }),
      });
      await expect(readPdfFile(open)).rejects.toMatchObject({ code: "pdf-locked" });
    },
  );

  it("knows a signed file, and that a form for a signature alone is not signed", async () => {
    expect(factsOf(await readPdfFile(await signedPdf())).signed).toBe(true);
    const empty = await makePdf({
      pages: ["Sign here"],
      more: (pdf) =>
        void pdf.context.register(
          dict(pdf.context, { Subtype: "Widget", FT: "Sig", T: PDFString.of("Sign here") }),
        ),
    });
    expect(factsOf(await readPdfFile(empty)).signed).toBe(false);
  });

  it("tells damaged files from files that are no PDF", async () => {
    const good = await makePdf({ pages: ["a", "b", "c"], packed: false });
    const text = (value: string) => new TextEncoder().encode(value);
    await expect(readPdfFile(text("Hello"))).rejects.toMatchObject({ code: "not-a-pdf" });
    await expect(readPdfFile(new Uint8Array())).rejects.toMatchObject({ code: "not-a-pdf" });
    await expect(readPdfFile(text("%PDF-1.7\nnothing"))).rejects.toMatchObject({
      code: "pdf-damaged",
    });
    for (const share of [0.1, 0.3, 0.5])
      await expect(readPdfFile(good.slice(0, good.length * share))).rejects.toMatchObject({
        code: "pdf-damaged",
      });
    // A list of pages that contains itself.
    const circle = await makePdf({
      pages: ["a"],
      more: (pdf) => {
        const root = pdf.catalog.get(PDFName.of("Pages"));
        if (root)
          pdf.catalog
            .Pages()
            .Kids()
            .push(root as never);
      },
    });
    await expect(readPdfFile(circle)).rejects.toMatchObject({ code: "pdf-damaged" });
  });
});

describe("the new file (TOOL-17)", () => {
  it.each([true, false])("has the chosen pages, in order, turned (packed: %s)", async (packed) => {
    const one = await makePdf({ pages: ["One A", "One B", "One C"], packed });
    const two = await makePdf({ pages: ["Two A", "Two B"], size: [842, 595], turn: 270, packed });
    const { read } = await build(
      [one, two],
      [
        { file: 0, page: 2, turn: 0 },
        { file: 1, page: 1, turn: 0 },
        { file: 0, page: 0, turn: 90 },
        { file: 1, page: 0, turn: 180 },
      ],
    );
    expect(read.pages.map((page) => page.text)).toEqual(["One C", "Two B", "One A", "Two A"]);
    expect(read.pages.map(({ w, h }) => [Math.round(w * 0.75), Math.round(h * 0.75)])).toEqual([
      [595, 842],
      [595, 842],
      [842, 595],
      [595, 842],
    ]);
    expect(read.info.Title).toBe("New file");
  });

  it("keeps what only the letters of a page draw with, and names with odd bytes", async () => {
    // A name as some programs write it: one byte after the other, not all of them letters.
    const odd = `F${String.fromCharCode(0xe5, 0xad, 0x97)}`;
    const source = await makePdf({
      pages: ["x"],
      more: async (pdf, [sheet]) => {
        const { context } = pdf;
        const drawing = (steps: string) =>
          context.register(
            context.flateStream(steps, { Type: "XObject", Subtype: "Form", BBox: [0, 0, 10, 10] }),
          );
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        // Letters that are drawings themselves, without a list of what they use.
        const drawn = context.register(
          dict(context, {
            Type: "Font",
            Subtype: "Type3",
            CharProcs: { a: context.register(context.flateStream("10 0 d0 /G1 Do")) },
          }),
        );
        const steps = "BT /T3 12 Tf (a) Tj /F\u00e5\u00ad\u0097 9 Tf (x) Tj ET";
        const bytes = Uint8Array.from(steps, (letter) => letter.charCodeAt(0));
        sheet?.node.set(PDFName.of("Contents"), context.register(context.flateStream(bytes)));
        sheet?.node.set(
          PDFName.of("Resources"),
          dict(context, {
            Font: { T3: drawn, [odd]: font.ref },
            XObject: { G1: drawing("0 0 5 5 re f"), Unused: drawing("0 0 9 9 re f") },
          }),
        );
      },
    });
    const opened = await readPdfFile(source);
    const { bytes } = await buildPdf([opened], pagesOf(0, 1), {
      line: null,
      title: "Letters",
      made: new Date(),
    });
    const copy = await readPdfFile(bytes);
    const list = (group: string) => {
      const found = copy.context.lookup(copy.pages[0]?.resources?.get(PDFName.of(group)));
      return found instanceof PDFDict ? found.keys().map((key) => key.decodeText()) : [];
    };
    expect(list("XObject")).toEqual(["G1"]);
    expect(list("Font")).toHaveLength(2);
  });

  it("does not hide what was deleted: no text, no picture, no note of it", async () => {
    const source = await makePdf({
      pages: ["Keep this page", "Secret salary list", "Keep the last page"],
      packed: false,
      more: async (pdf, sheets) => {
        // All pages share one list of resources, as many programs write it.
        const { context } = pdf;
        const drawing = context.register(
          context.flateStream("q (Secret drawing) Tj Q", {
            Type: "XObject",
            Subtype: "Form",
            BBox: [0, 0, 10, 10],
          }),
        );
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        const [first, second] = sheets;
        const shared = context.register(
          dict(context, { Font: { F1: font.ref }, XObject: { Drawing: drawing } }),
        );
        for (const [i, sheet] of sheets.entries()) {
          sheet.node.set(PDFName.of("Resources"), shared);
          sheet.node.set(
            PDFName.of("Contents"),
            context.register(
              context.flateStream(
                i === 1
                  ? "BT /F1 12 Tf 40 700 Td (Secret salary list) Tj ET /Drawing Do"
                  : `BT /F1 12 Tf 40 700 Td (Keep page ${i + 1}) Tj ET`,
              ),
            ),
          );
        }
        // A link and a note on the first page lead to the second one.
        first?.node.set(
          PDFName.of("Annots"),
          context.obj([
            dict(context, {
              Type: "Annot",
              Subtype: "Link",
              Rect: [0, 0, 50, 50],
              Dest: [second?.ref, "Fit"],
              P: second?.ref,
            }),
            dict(context, {
              Type: "Annot",
              Subtype: "Link",
              Rect: [0, 0, 50, 50],
              A: { S: "URI", URI: PDFString.of("https://example.com/"), Next: { S: "JavaScript" } },
            }),
            dict(context, {
              Type: "Annot",
              Subtype: "Link",
              Rect: [0, 0, 50, 50],
              A: { S: "JavaScript", JS: PDFString.of("app.alert(1)") },
            }),
          ]),
        );
      },
    });
    expect(await insides(source)).toContain("Secret drawing");
    for (const withLine of [false, true]) {
      const { bytes, read } = await build([source], take(0, 2), { line: withLine });
      expect(read.pages.map((page) => page.text.split("\n")[0])).toEqual([
        expect.stringContaining("Keep page 1"),
        expect.stringContaining("Keep page 3"),
      ]);
      const inside = await insides(bytes);
      expect(inside).not.toMatch(/Secret|JavaScript|app\.alert/);
      expect(inside).toContain("https://example.com/");
    }
  });

  it("keeps a filled form as it looks, and says when it cannot", async () => {
    const form = await makePdf({
      pages: ["Form"],
      more: (pdf, [page]) => {
        if (!page) return;
        const field = pdf.getForm().createTextField("name");
        field.setText("Mary Kollie");
        field.addToPage(page, { x: 40, y: 500, width: 200, height: 24 });
        const tick = pdf.getForm().createCheckBox("yes");
        tick.addToPage(page, { x: 40, y: 400, width: 20, height: 20 });
        tick.check();
      },
    });
    const { read, lost } = await build([form], take(0), { line: true });
    expect(lost).toBe(0);
    const [page] = read.pages;
    const value = page?.items.find((item) => item.text === "Mary Kollie");
    expect(value?.x).toBeGreaterThan(40 / 0.75);
    expect(value?.x).toBeLessThan(60 / 0.75);
    expect(value?.y).toBeGreaterThan((842 - 524) / 0.75);
    expect(value?.y).toBeLessThan((842 - 500) / 0.75);

    const bare = await makePdf({
      pages: ["Form"],
      more: (pdf, [page]) => {
        const note = pdf.context.register(
          dict(pdf.context, {
            Subtype: "Widget",
            FT: "Tx",
            V: PDFString.of("No drawing"),
            Rect: [40, 500, 240, 524],
          }),
        );
        page?.node.set(PDFName.of("Annots"), pdf.context.obj([note]));
      },
    });
    expect((await build([bare], take(0))).lost).toBe(1);
  });

  it("keeps a layer switched off that was switched off", async () => {
    const layered = await makePdf({
      pages: ["Layers"],
      more: (pdf, [page]) => {
        const { context } = pdf;
        const layer = context.register(dict(context, { Type: "OCG", Name: PDFString.of("Notes") }));
        const other = context.register(dict(context, { Type: "OCG", Name: PDFString.of("Other") }));
        pdf.catalog.set(
          PDFName.of("OCProperties"),
          dict(context, { OCGs: [layer, other], D: { BaseState: "OFF", ON: [other] } }),
        );
        page?.node
          .Resources()
          ?.set(PDFName.of("Properties"), dict(context, { Hidden: layer, Seen: other }));
        page?.node.addContentStream(
          context.register(context.stream("/OC /Hidden BDC EMC /OC /Seen BDC EMC")),
        );
      },
    });
    const { bytes } = await build([layered], take(0), { line: true });
    const { context, catalog } = await readPdfFile(bytes);
    const layers = String(context.lookup(catalog.get(PDFName.of("OCProperties"))));
    const [, hidden] = /\/OFF \[ (\d+) 0 R \]/.exec(layers) ?? [];
    expect(
      String(
        context.enumerateIndirectObjects().find(([ref]) => `${ref.objectNumber}` === hidden)?.[1],
      ),
    ).toContain("Notes");
  });

  it("works through 200 pages, and says how far it is", async () => {
    const long = await makePdf({ pages: Array.from({ length: 200 }, (_, i) => `Page ${i + 1}`) });
    const source = await readPdfFile(long);
    const steps: number[] = [];
    const { bytes } = await buildPdf([source], pagesOf(0, 200).toReversed(), {
      line,
      title: "Long",
      made,
      progress: (done) => void steps.push(done),
    });
    expect(steps).toHaveLength(200);
    const read = await readPdf(bytes);
    expect(read.pages).toHaveLength(200);
    expect(read.pages[0]?.text).toContain("Page 200");
    // One line for all pages, not two hundred.
    expect(bytes.length).toBeLessThan(long.length + 60_000);
  });
});

describe("the Corex line on pages from others (TOOL-22)", () => {
  it.each([0, 90, 180, 270])("stands below what is seen on a page turned by %i", async (turn) => {
    // A text at the very edge on all four sides: the line may not come near any of them.
    const full = await makePdf({
      pages: ["Top"],
      turn,
      more: async (pdf, [page]) => {
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        page?.drawText("Edge", { x: 270, y: 1, size: 12, font });
        page?.drawText("Edge", { x: 270, y: 830, size: 12, font });
        page?.drawText("Edge", { x: 1, y: 420, size: 12, font });
        page?.drawText("Edge", { x: 565, y: 420, size: 12, font });
      },
    });
    for (const more of [0, 90]) {
      const { read } = await build([full], [{ file: 0, page: 0, turn: more }], { line: true });
      const [page] = read.pages;
      if (!page) throw new Error("no page");
      const seen = (turn + more) % 180 === 0 ? { w: 595, h: 842 } : { w: 842, h: 595 };
      expect(page.w * 0.75).toBeCloseTo(seen.w, 0);
      // The page only grew at its lower edge.
      const room = page.h * 0.75 - seen.h;
      expect(room).toBeGreaterThan(18);
      expect(room).toBeLessThan(40);
      const credit = page.items.find((item) => item.text === CREDIT);
      expect(credit).toBeDefined();
      expect((credit?.y ?? 0) * 0.75).toBeGreaterThan(seen.h + 5);
      expect(credit?.y).toBeLessThan(page.h - 3);
      const middle = (credit?.x ?? 0) + (credit?.w ?? 0) / 2;
      expect(Math.abs(middle - page.w / 2)).toBeLessThan(3);
      expect(page.items.filter((item) => item.text === "Edge")).toHaveLength(4);
    }
  });

  it("is on every page without an account, and nowhere with one", async () => {
    const file = await makePdf({ pages: ["a", "b", "c"] });
    const free = await build([file], take(0, 1, 2), { line: true });
    expect(free.read.pages.every((page) => page.text.includes(CREDIT))).toBe(true);
    const clean = await build([file], take(0, 1, 2));
    expect(clean.read.pages.some((page) => page.text.includes("Corex"))).toBe(false);
    expect(clean.read.pages[0]).toMatchObject({ text: "a" });
  });

  it("stays when the page ends with drawing steps that nobody closed", async () => {
    const messy = await makePdf({
      pages: ["Messy"],
      more: (pdf, [page]) => {
        const { context } = pdf;
        page?.node.addContentStream(
          context.register(context.stream("q q 0 0 1 1 re W n 0 0 0 0 0 0 cm")),
        );
      },
    });
    const [page] = (await build([messy], take(0), { line: true })).read.pages;
    expect((page?.items.find((item) => item.text === CREDIT)?.w ?? 0) * 0.75).toBeGreaterThan(100);
  });

  it("is smaller on a till receipt and larger on a poster", () => {
    const [w, h] = [LINE.w * 0.75, LINE.h * 0.75];
    const share = (box: [number, number, number, number], points = 1) =>
      withLine(box, 0, { w, h }, points).at[0] ?? 0;
    expect(share([0, 0, 595, 842])).toBeCloseTo(1);
    expect(share([0, 0, 200, 600])).toBeLessThan(0.4);
    expect(share([0, 0, 40, 600]) * w).toBeLessThan(40);
    expect(share([0, 0, 2384, 3370])).toBeGreaterThan(3.5);
    // A drawing whose steps are 10 points long.
    expect(share([0, 0, 59.5, 84.2], 10) * 10).toBeCloseTo(1);
  });
});
