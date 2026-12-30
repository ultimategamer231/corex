import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { COUNTRY_STARTS } from "@/content/countries";
import { isCountry } from "./countries";
import { showFor } from "./show";
import { rateOn, type Tax, taxName } from "./tax-rates";
import { keptFigures, periodName, returnState, taxSum } from "./taxes";

const APP = join(__dirname, "..");
const show = showFor("LR");

describe("a tax with a new percentage and a new name (FIN-25)", () => {
  const tax: Tax = {
    id: "t",
    name: "GST",
    active: true,
    claim: "100",
    rates: [
      { percent: "16", from: "2027-06-01", name: null },
      { percent: "15", from: "2027-01-01", name: "VAT" },
      { percent: "13", from: "2026-05-01", name: null },
    ],
  };
  it("has the name and percentage of the day, and keeps a name until the next one", () => {
    expect(rateOn(tax, "2026-04-30")).toBeNull();
    expect(taxName(tax, "2026-12-31", show)).toBe("GST 13%");
    expect(taxName(tax, "2027-01-01", show)).toBe("VAT 15%");
    expect(taxName(tax, "2027-06-01", show)).toBe("VAT 16%");
  });
});

describe("the starting settings of a country", () => {
  it("have a source for every rate and every answer, and the day they were looked up", () => {
    for (const [code, start] of Object.entries(COUNTRY_STARTS)) {
      expect(isCountry(code)).toBe(true);
      if (!start) continue;
      expect(start.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const rate of start.tax) {
        expect(rate.sources.length).toBeGreaterThan(0);
        expect(rate.sources.map((s) => s.name).join("; ").length).toBeLessThanOrEqual(300);
      }
      const from = [...start.tax.flatMap((t) => t.sources)];
      for (const source of [...from, ...Object.values(start.answers).map((a) => a.source)])
        expect(source.url).toMatch(/^https:\/\//);
      for (const { answer } of Object.values(start.answers)) expect(answer).not.toBe("");
    }
  });

  it("are the only place in the code with a rate of a tax", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return files(path);
        return /\.tsx?$/.test(path) && !path.includes(".test.") ? [path] : [];
      });
    const rate = /\b(gst|vat|tax)\w*\b[^\n]{0,40}\b\d+([.,]\d+)?\s?(%|percent)|percent:\s*"?\d/i;
    const found = ["app", "components", "lib", "words"]
      .flatMap((dir) => files(join(APP, dir)))
      .filter((path) => rate.test(readFileSync(path, "utf8")))
      .map((path) => relative(APP, path));
    expect(found).toEqual([]);
    expect(rate.test(readFileSync(join(APP, "content/countries.ts"), "utf8"))).toBe(true);
  });
});

describe("a return", () => {
  const made = {
    status: "filed",
    due_minor: 0,
    left_minor: 0,
    settled_minor: 0,
    left_over: null,
    used_in: null,
  };
  it("says what is open", () => {
    const said = (r: Partial<typeof made> | Record<string, unknown>) =>
      returnState({ ...made, ...r } as Parameters<typeof returnState>[0]).label;
    expect(said({})).toBe("Nothing to pay");
    expect(said({ due_minor: 500 })).toBe("To be paid");
    expect(said({ due_minor: 500, settled_minor: 200 })).toBe("Partly paid");
    expect(said({ due_minor: 500, settled_minor: 500 })).toBe("Paid");
    expect(said({ left_minor: 500, left_over: "carry" })).toBe("For the next return");
    expect(said({ left_minor: 500, left_over: "carry", used_in: "x" })).toBe(
      "Used in a later return",
    );
    expect(said({ left_minor: 500, left_over: "ask_back" })).toBe("Money to come");
    expect(said({ left_minor: 500, left_over: "ask_back", settled_minor: 500 })).toBe("Money came");
    expect(said({ status: "void", due_minor: 500 })).toBe("Taken back");
  });

  it("names its period, and shows the figures it was made with in its own currency", () => {
    expect(periodName("2026-10-01", "2026-10-31", show)).toBe("October 2026");
    expect(periodName("2026-10-01", "2026-12-31", show)).toBe("October 2026 to December 2026");
    const kept = [
      {
        side: "sold",
        source: null,
        name: "GST",
        percent: 10,
        net: 100,
        tax: 10,
        cost: 0,
        net_own: 19_000,
        tax_own: 1_900,
        cost_own: 0,
      },
    ];
    const [figure] = keptFigures(kept);
    expect(figure).toMatchObject({ net: 19_000, tax: 1_900 });
    expect(taxSum(keptFigures(kept), "sold")).toBe(1_900);
    expect(taxSum(keptFigures(kept), "bought")).toBe(0);
  });
});
