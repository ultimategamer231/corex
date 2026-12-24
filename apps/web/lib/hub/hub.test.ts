import { HUB_RESERVED_ADDRESSES } from "@corex/core/hub";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sheets } from "@/content/hub/sheets";
import { hubBand, hubGroups, jobPanels } from "@/content/hub/copy";
import { codeTools } from "@/content/hub/tools";
import { demoBySubdomain } from "../demo";
import { fileTools, hubTools } from "./catalog";
import { priceLabel } from "./price";
import { matches, searchText } from "./search";
import * as store from "./store";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("search", () => {
  const loan = searchText("Loan repayment calculator", "Every payment", "borrow lending", "Calc");

  it("finds a tool by its title, its line and its other words", () => {
    for (const query of ["loan", "LOAN calculator", "borrow", "payment every", "", "  "])
      expect(matches(loan, query), query).toBe(true);
    expect(matches(loan, "loan school")).toBe(false);
  });

  it("forgives a plural, accents and punctuation", () => {
    expect(matches(loan, "loans")).toBe(true);
    expect(matches(loan, "Loán, repayment!")).toBe(true);
  });
});

it("writes prices in whole dollars when it can", () => {
  expect(priceLabel(0)).toBe("Free");
  expect(priceLabel(900)).toBe("$9");
  expect(priceLabel(1250)).toBe("$12.50");
});

describe("the list of tools", () => {
  it("gives every guide and calculator one address, a line and search words", () => {
    expect(new Set(codeTools.map((t) => t.slug)).size).toBe(codeTools.length);
    for (const tool of codeTools) {
      expect(tool.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(tool.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(tool.line.length).toBeLessThanOrEqual(60);
      expect(tool.words).not.toBe("");
    }
  });

  it("keeps every address of the website away from the files in Corex Admin", () => {
    for (const { slug } of codeTools) expect(HUB_RESERVED_ADDRESSES, slug).toContain(slug);
    for (const { id } of hubGroups) expect(HUB_RESERVED_ADDRESSES, id).toContain(id);
  });

  it("points jobs and the homepage band only at real guides, calculators and demos", () => {
    const slugs = new Set(codeTools.map((t) => t.slug));
    for (const job of jobPanels) {
      expect(slugs, job.id).toContain(job.guide.slug);
      if (job.demo) expect(demoBySubdomain(job.demo.subdomain), job.id).toBeDefined();
    }
    expect(hubBand.slugs.filter((slug) => slugs.has(slug)).length).toBeGreaterThanOrEqual(3);
    expect(new Set(hubGroups.map((g) => g.type)).size).toBe(4);
  });

  it("adds the published files, and works without a database", async () => {
    vi.stubEnv("HUB_STORE", "");
    expect((await hubTools()).map((t) => t.type)).not.toContain("template");
    vi.stubEnv("HUB_STORE", "memory");
    expect((await hubTools())[0]?.slug).toBe("tuition-tracker");
  });

  it("builds without the database, but later passes its error on so the last page stays", async () => {
    vi.spyOn(store, "hubStoreFromEnv").mockReturnValue({
      ...store.hubStoreFromEnv({}),
      published: () => Promise.reject(new Error("database is down")),
    });
    await expect(fileTools()).rejects.toThrow("database is down");
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    expect(await fileTools()).toEqual([]);
  });
});

describe("the sample sheets", () => {
  const number = (text: string | undefined) => Number((text ?? "").replaceAll(",", "")) || 0;

  it("adds up", () => {
    const [, ...fees] = sheets.fees.rows;
    const total = fees.pop();
    // 70% of the fee is due, as in the file's example.
    for (const [, , fee, paid, owed, late, status] of fees) {
      expect(number(fee) - number(paid)).toBe(number(owed));
      expect(number(late)).toBe(Math.max(0, Math.round(number(fee) * 0.7) - number(paid)));
      expect(status).toBe(number(late) > 0 ? "Late" : number(owed) > 0 ? "On time" : "Paid");
    }
    for (const column of [2, 3, 4, 5])
      expect(fees.reduce((sum, row) => sum + number(row[column]), 0)).toBe(number(total?.[column]));

    const [, , ...lines] = sheets.cash.rows;
    let [usd, lrd] = [320, 14_500];
    for (const [what, place, moneyIn, moneyOut, usdLeft, lrdLeft] of lines) {
      const change = number(moneyIn) - number(moneyOut);
      if (place === "Cash box USD") usd += change;
      else lrd += change;
      usd += number(/^Changed to USD (\d+)$/.exec(what ?? "")?.[1]);
      expect([number(usdLeft), number(lrdLeft)]).toEqual([usd, lrd]);
    }
  });

  it("has a cell for every column", () => {
    for (const sheet of Object.values(sheets)) {
      expect(sheet.tabs).toContain(sheet.tab);
      expect(sheet.widths.split(" ")).toHaveLength(sheet.align.length);
      for (const row of sheet.rows) expect(row).toHaveLength(sheet.align.length);
    }
  });
});
