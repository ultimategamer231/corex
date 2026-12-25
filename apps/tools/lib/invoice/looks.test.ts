import { beforeAll, describe, expect, it } from "vitest";
import {
  invoiceLookList,
  invoiceTableList,
  type InvoiceTitle,
  invoiceTitleList,
  invoiceTitles,
} from "@/content/invoices";
import { contrastRatio } from "../draw/color";
import { A4, type Page, type Picture } from "../draw/page";
import { bounds } from "../draw/path";
import { pagesToPdf } from "../draw/pdf";
import { faults, fontsFromDisk, readPdf } from "../draw/testing";
import { letterReport } from "../draw/text";
import { type Paper, readPaper } from "./draft";
import { paperColor, paperDraw, wantedColor } from "./looks";
import { invoiceSamples, receiptSamples, usualInvoice, usualReceipt } from "./samples";

beforeAll(fontsFromDisk);

const wide: Picture = {
  width: 300,
  height: 100,
  source: null as unknown as CanvasImageSource,
  pixels: () => new Uint8ClampedArray(300 * 100 * 4).fill(90),
};
const tall: Picture = { ...wide, width: 100, height: 300 };

const looking = <T extends Paper>(paper: T, style: Partial<Paper["style"]>): T => ({
  ...paper,
  style: { ...paper.style, ...style },
});
const draw = (paper: Paper, logo: Picture | null = null, mark = true) =>
  paperDraw(paper, logo, mark)(letterReport());
const wordsOf = (page: Page) => page.items.flatMap((i) => (i.kind === "text" ? [i] : []));
const joined = (pages: Page[], from: string) =>
  pages
    .flatMap(wordsOf)
    .filter((w) => w.from === from)
    .map((w) => w.text)
    .join("")
    .replace(/\s+/g, "");

/** Texts under a page's lower room, under the Corex line, or on a filled place they leave. */
function lowFaults(page: Page): string[] {
  const line = wordsOf(page).find((w) => w.from === "fixed:corex");
  return wordsOf(page)
    .filter((w) => !["fixed:corex", "fixed:page"].includes(w.from) && line && w.y > line.y - 14)
    .map((w) => `too low: ${w.text}`);
}

function check(paper: Paper, logo: Picture | null, where: string) {
  const pages = draw(paper, logo);
  for (const [n, page] of pages.entries()) {
    expect([...faults(page), ...lowFaults(page)], `${where}, page ${n + 1}`).toEqual([]);
    for (const item of page.items)
      if (item.kind === "image")
        expect(item.x >= 0 && item.y >= 0 && item.x + item.w <= A4.w, `${where}: logo`).toBe(true);
    expect(wordsOf(page).filter((w) => w.from === "fixed:corex")).toHaveLength(1);
  }
  return pages;
}

describe("invoices hold whatever is typed (TOOL-19)", () => {
  for (const look of invoiceLookList)
    it(`${look}, with all 8 tables`, () => {
      for (const table of invoiceTableList)
        for (const [name, sample] of Object.entries(invoiceSamples)) {
          // The logo takes turns, so that every look meets none, a wide and a tall one.
          for (const logo of table === "lines" ? [null, wide, tall] : [wide]) {
            const paper = looking(sample, { look, table });
            const pages = check(paper, logo, `${look}, ${table}, ${name} texts`);
            // Every item once, in its order, and none on two pages.
            paper.content.items.forEach((item, i) => {
              expect(joined(pages, `item:${i}:name`), `${look} ${table} ${name} item ${i}`).toBe(
                item.name.replace(/\s+/g, ""),
              );
              const on = pages.filter((p) => p.spots.some((s) => s.from === `item:${i}:name`));
              if (item.name.length < 100) expect(on).toHaveLength(1);
            });
            // The totals have an item above them on their page.
            const last = pages.findLast((p) => p.spots.some((s) => s.from === "title:total"));
            const items = last?.spots.filter((s) => s.from.startsWith("item:")) ?? [];
            expect(items.length, `${look} ${table} ${name}: totals alone`).toBeGreaterThan(0);
          }
        }
    });

  it("goes on with the titles of the table on every page", () => {
    const pages = draw(looking(invoiceSamples.long, { look: "classic" }));
    expect(pages.length).toBeGreaterThan(1);
    pages.forEach((page, n) => {
      const has = page.spots.some((s) => s.from.startsWith("item:"));
      const titles = page.spots.filter((s) => s.from === "title:quantity").length;
      expect(titles > 0, `page ${n + 1}`).toBe(has);
      expect(wordsOf(page).find((w) => w.from === "fixed:page")?.text).toBe(
        `${n + 1} / ${pages.length}`,
      );
    });
    expect(joined(draw(usualInvoice), "fixed:page")).toBe("");
  });

  it("holds 100 items and any number of them at the end of a page", () => {
    for (let count = 1; count <= 100; count += count < 40 ? 1 : 12) {
      const items = Array.from({ length: count }, (_, i) => ({
        name: `Item ${i}`,
        quantity: "1",
        price: "1",
      }));
      const paper = { ...usualInvoice, content: { ...usualInvoice.content, items } };
      const pages = check(paper, null, `${count} items`);
      const last = pages.findLast((p) => p.spots.some((s) => s.from === "title:total"));
      expect(last?.spots.some((s) => s.from.startsWith("item:"))).toBe(true);
    }
  });
});

describe("receipts hold whatever is typed (TOOL-19)", () => {
  for (const look of invoiceLookList)
    it(look, () => {
      for (const two of [false, true])
        for (const [name, sample] of Object.entries(receiptSamples))
          for (const logo of [null, wide, tall]) {
            const paper = looking(sample, { look, two });
            const pages = draw(paper, logo);
            const where = `${look}, ${name} texts${two ? ", two on a page" : ""}`;
            // Only texts at the limit of every box may need a second page.
            expect(pages.length, where).toBeLessThanOrEqual(name.length > 4 || two ? 1 : 2);
            for (const page of pages) {
              expect(faults(page), where).toEqual([]);
              if (!two) expect(lowFaults(page), where).toEqual([]);
            }
          }
    });

  it("gives the customer and the shop the same receipt, with a line to cut along", () => {
    const [page] = draw(looking(usualReceipt, { two: true }));
    if (!page) throw new Error("no page");
    const half = (lower: boolean) =>
      wordsOf(page)
        .filter((w) => w.y > A4.h / 2 === lower)
        .map((w) => ({
          x: Math.round(w.x),
          y: Math.round(w.y - (lower ? A4.h / 2 : 0)),
          text: w.text,
        }));
    const without = (copy: string, lower: boolean) => half(lower).filter((w) => w.text !== copy);
    expect(without("Customer copy", false)).toEqual(without("Shop copy", true));
    expect(half(false).map((w) => w.text)).toContain("Customer copy");
    expect(half(true).map((w) => w.text)).toContain("Shop copy");
    expect(wordsOf(page).filter((w) => w.from === "fixed:corex")).toHaveLength(2);
    expect(page.items.some((i) => i.kind === "stroke" && i.dash)).toBe(true);
  });
});

/** Every box that a person can change and that has something in it. */
const fixed = ["fixed:sum", "fixed:words", "fixed:corex", "fixed:page", "fixed:between"];

describe("every text can be changed (TOOL-18)", () => {
  it("names the box of each text, and shows every box that was filled in", () => {
    const invoice: Paper = {
      ...usualInvoice,
      business: { ...usualInvoice.business, taxNumber: "TIN 500 0118" },
      content: { ...usualInvoice.content, tax: { name: "Goods tax", rate: "10" } },
    };
    const boxes = {
      invoice: [
        ...["name", "address", "phone", "email", "taxNumber"].map((box) => `business:${box}`),
        ...["number", "date", "due", "customer", "details", "discount", "tax", "taxName"],
        ...["rate", "notes", "item:0:name", "item:0:quantity", "item:0:price"],
      ],
      receipt: [
        ...["number", "date", "from", "details", "reason", "way", "reference", "receivedBy"],
      ],
    };
    const seen = new Set<string>();
    for (const look of invoiceLookList)
      for (const two of [false, true])
        for (const paper of [invoice, usualReceipt]) {
          const pages = draw(looking(paper, { look, two }));
          for (const { from, text } of pages.flatMap(wordsOf)) {
            seen.add(from);
            if (from.startsWith("fixed:")) expect(fixed, `"${text}"`).toContain(from);
            else if (from.startsWith("title:"))
              expect(invoiceTitleList, `"${text}"`).toContain(from.slice(6));
          }
          // Two receipts on a page have no room for the address of the customer.
          for (const box of boxes[paper.kind])
            if (!(two && box === "details" && paper.kind === "receipt"))
              expect(joined(pages, box), `${look} ${paper.kind}: ${box}`).not.toBe("");
        }
    for (const title of invoiceTitleList)
      if (!["giveBack", "inUSD"].includes(title)) expect([...seen]).toContain(`title:${title}`);
  });

  it("shows a changed title in every look, and nothing for an empty one", () => {
    const titles = Object.fromEntries(
      invoiceTitleList.map((title) => [title, `${invoiceTitles[title].slice(0, 6)}ü`]),
    ) as Record<InvoiceTitle, string>;
    const empty = Object.fromEntries(invoiceTitleList.map((title) => [title, ""]));
    for (const look of invoiceLookList)
      for (const paper of [usualInvoice, usualReceipt]) {
        for (const { from, text } of draw(looking(paper, { look, titles })).flatMap(wordsOf))
          if (from.startsWith("title:"))
            expect(text.trim(), look).toBe(titles[from.slice(6) as InvoiceTitle]);
        const pages = draw(looking(paper, { look, titles: empty }));
        expect(pages.flatMap(wordsOf).filter((w) => w.from.startsWith("title:"))).toEqual([]);
        expect(faults(pages[0] as Page), look).toEqual([]);
      }
  });

  it("opens the box under every tap", () => {
    for (const look of invoiceLookList)
      for (const page of draw(looking(usualInvoice, { look })))
        for (const spot of page.spots)
          expect(spot.w > 0 && spot.h > 0 && spot.x >= 0 && spot.x + spot.w <= A4.w + 1).toBe(true);
  });
});

describe("the sums on the paper", () => {
  const text = (paper: Paper) =>
    draw(paper)
      .flatMap(wordsOf)
      .map((w) => w.text.trim());

  it("shows what the mock-up shows", () => {
    for (const look of invoiceLookList) {
      const shown = text(looking(usualInvoice, { look })).join("|");
      for (const sum of [
        "500.00",
        "718.00",
        "\u221235.90",
        "US$697.10",
        "\u2212300.00",
        "US$397.10",
        "L$128,963.50",
      ])
        expect(shown, look).toContain(sum);
      const receipt = text(looking(usualReceipt, { look })).join(" ");
      for (const part of [
        "US$397.10",
        "Three hundred ninety-seven US dollars and ten cents",
        "US$0.00",
      ])
        expect(receipt, look).toContain(part);
    }
  });

  it("names a deposit above the total as money to give back, without a minus", () => {
    const paper: Paper = {
      ...usualInvoice,
      content: { ...usualInvoice.content, deposit: "700", due: "" },
    };
    for (const look of invoiceLookList) {
      const shown = text(looking(paper, { look }));
      expect(shown, look).toContain("To give back");
      expect(shown, look).toContain("US$2.90");
      expect(shown, look).not.toContain("Balance due");
    }
  });

  it("leaves out what is not there", () => {
    const shown = text(invoiceSamples.short);
    for (const title of [
      "Subtotal",
      "Discount",
      "Delivery",
      "Deposit received",
      "Balance due",
      "Notes",
    ])
      expect(shown).not.toContain(title);
    expect(shown).toContain("Total");
  });
});

describe("the color (TOOL-23)", () => {
  it("is made darker until it can be read, and says so", () => {
    for (const color of ["#ffffff", "#ffe066", "#00ff00", "#6b2748", "#000000"]) {
      const { style } = looking(usualInvoice, { color });
      expect(contrastRatio(paperColor(style), "#ffffff")).toBeGreaterThanOrEqual(4.5);
      expect(paperColor(style) === wantedColor(style)).toBe(contrastRatio(color, "#ffffff") >= 4.5);
    }
    for (const look of invoiceLookList) {
      const { style } = looking(usualInvoice, { look });
      expect(paperColor(style), look).toBe(wantedColor(style));
    }
  });
});

describe("the files (TOOL-05, TOOL-22)", () => {
  it("has real text in the PDF, with and without the Corex line", async () => {
    for (const look of invoiceLookList)
      for (const paper of [usualInvoice, usualReceipt])
        for (const mark of [true, false]) {
          const pages = draw(looking(paper, { look }), wide, mark);
          const pdf = await readPdf(
            await pagesToPdf(pages, { title: "Invoice 0024", made: new Date(0) }),
          );
          expect(pdf.pages).toHaveLength(1);
          const read = pdf.pages[0]?.text.replace(/\s+/g, " ") ?? "";
          expect(read, look).toContain("Riverside Learning Center");
          expect(read, look).toContain(paper.kind === "invoice" ? "US$697.10" : "MM 4471 2093");
          expect(read.includes("Made with Corex Tools"), look).toBe(mark);
        }
  });

  it("looks the same with and without the line", () => {
    for (const look of invoiceLookList)
      for (const paper of [invoiceSamples.long, usualReceipt]) {
        const [marked, plain] = [true, false].map((mark) =>
          draw(looking(paper, { look }), wide, mark).map((page) =>
            page.items.filter((i) => i.kind !== "text" || i.from !== "fixed:corex"),
          ),
        );
        expect(plain).toEqual(marked);
      }
  });

  it("keeps the line on white, away from the frame and the colored side", () => {
    for (const look of invoiceLookList)
      for (const page of draw(looking(usualInvoice, { look }))) {
        const line = wordsOf(page).find((w) => w.from === "fixed:corex");
        if (!line) throw new Error("no line");
        for (const item of page.items) {
          if (item.kind !== "fill") continue;
          const b = bounds(item.path);
          const over =
            b.x < line.x + line.shaped.width &&
            b.x + b.w > line.x &&
            b.y < line.y &&
            b.y + b.h > line.y - 9;
          expect(over, look).toBe(false);
        }
      }
  });
});

it("draws every sample that a saved document can be", () => {
  for (const paper of [...Object.values(invoiceSamples), ...Object.values(receiptSamples)])
    expect(readPaper(paper)).toEqual(paper);
});
