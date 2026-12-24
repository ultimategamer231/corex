import { describe, expect, it } from "vitest";
import { jobPanels } from "@/content/hub/copy";
import { guides } from "@/content/hub/guides";
import { codeTools } from "@/content/hub/tools";
import { productOrder, products } from "@/content/products";
import { type Guide, guideBySlug, headingId, headings, tableRows } from "./guide";

const slugs = codeTools.filter((tool) => tool.type === "guide").map((tool) => tool.slug);
const all = slugs.map((slug) => {
  const guide = guideBySlug(slug);
  if (!guide) throw new Error(`No text for ${slug}`);
  return guide;
});
const byslug = (slug: string) => guideBySlug(slug) as Guide;

/** The rows of the table with this title, without its heading. */
function table(slug: string, title: string): string[][] {
  const [, rest = ""] = byslug(slug).body.split(`title="${title}"`);
  return tableRows(rest.split("</Table>")[0] ?? "").slice(1);
}
const num = (text = "") => Number(text.replace(/[,+%]/g, "") || 0);
const column = (rows: string[][], c: number) => rows.map((row) => num(row[c]));
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe("guides", () => {
  it("has a text and its surroundings for every guide in the list, and no others", () => {
    expect(Object.keys(guides).sort()).toEqual([...slugs].sort());
    expect(guideBySlug("loan-calculator")).toBeUndefined();
    expect(guideBySlug("../../../package")).toBeUndefined();
    expect(guideBySlug("constructor")).toBeUndefined();
  });

  it("links to real files, demos and tools", () => {
    const files = jobPanels.map((job) => job.template.slug);
    const demos = productOrder.flatMap((p) => products[p].demos.map((d) => d.subdomain));
    for (const { copy, tool } of all) {
      expect(files).toContain(copy.file.slug);
      if ("demo" in copy.software) expect(demos).toContain(copy.software.demo);
      for (const next of copy.next) {
        expect(codeTools.map((t) => t.slug)).toContain(next);
        expect(next).not.toBe(tool.slug);
      }
      expect(copy.description.length).toBeLessThanOrEqual(160);
    }
  });

  it("gives every heading its own address", () => {
    for (const { body } of all) {
      const ids = headings(body).map((h) => h.id);
      expect(ids.length).toBeGreaterThanOrEqual(5);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).not.toContain("");
    }
    expect(headingId("Know the difference: owing, being late?")).toBe(
      "know-the-difference-owing-being-late",
    );
  });

  it("keeps to our style: no long dashes, no exclamation marks, no code in braces", () => {
    for (const { body, tool } of all) {
      expect(body, tool.slug).not.toMatch(/[–—!{}]/);
      expect(body, tool.slug).not.toMatch(/fully offline|FundFlow|StayDesk|StockFlow|Bursar/i);
    }
  });

  it("names a source for what the Central Bank says", () => {
    const { body } = byslug("start-a-susu-business");
    expect(body.match(/https:\/\/www\.cbl\.org\.lr\//g)?.length).toBeGreaterThanOrEqual(3);
  });
});

describe("the sums in the guides", () => {
  it("cashbook: balances follow from the lines", () => {
    const rows = table("usd-and-lrd-cashbook", "One day in a cashbook");
    const [opening = [], ...lines] = rows;
    let [usd, lrd] = [num(opening[3]), num(opening[4])];
    for (const line of lines) {
      usd += num(line[1]);
      lrd += num(line[2]);
      expect([num(line[3]), num(line[4])], line[0]).toEqual([usd, lrd]);
    }
    expect([usd, lrd]).toEqual([415, 8800]);
    expect(9500 / 190).toBe(50);
    expect(100 + 19000 / 190).toBe(200);
    expect(100 + 19000 / 200).toBe(195);
    expect(10 + 1900 / 190).toBe(20);
  });

  it("cashbook: the month", () => {
    const [moneyIn, moneyOut, left] = table("usd-and-lrd-cashbook", "One month, converted once");
    for (const c of [1, 2]) expect(num(moneyIn?.[c]) - num(moneyOut?.[c])).toBe(num(left?.[c]));
    expect(num(left?.[1]) + num(left?.[2]) / 190).toBe(1250);
  });

  it("susu: every week, the total and the box", () => {
    const rows = table("start-a-susu-business", "A round of ten members, L$500 a week");
    for (const row of rows) expect(num(row[1]) - num(row[2]) - num(row[3])).toBe(num(row[4]));
    for (const c of [1, 2, 3])
      expect(sum(column(rows.slice(0, -1), c))).toBe(num(rows.at(-1)?.[c]));
    expect(num(rows.at(-1)?.[1])).toBe(10 * 10 * 500);
    const box = column(
      table("start-a-susu-business", "The box after week 4, one payment missing"),
      1,
    );
    expect(box).toEqual([4 * 5000 - 500, 3 * 4900, 3 * 100, 19500 - 14700 - 300]);
  });

  it("tuition: the plan, Samuel and the day's payments", () => {
    let paid = 0;
    for (const [, share, now, then] of table(
      "tuition-collection",
      "A payment plan for a fee of $200",
    )) {
      paid += num(now);
      expect(num(now)).toBe((200 * num(share)) / 100);
      expect(num(then)).toBe(paid);
    }
    expect(paid).toBe(200);
    expect([180 - 100, (180 * 70) / 100, (180 * 70) / 100 - 100, 80 - 26]).toEqual([
      80, 126, 26, 54,
    ]);
    const day = table("tuition-collection", "One day of payments in USD");
    for (const row of day) expect(num(row[2]) - num(row[1])).toBe(num(row[3]));
    for (const c of [1, 2, 3]) expect(sum(column(day.slice(0, -1), c))).toBe(num(day.at(-1)?.[c]));
  });
});
