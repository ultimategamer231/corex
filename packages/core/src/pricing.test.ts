import { describe, expect, it } from "vitest";
import { creditPart, lineAmount, priceLines, taxOf } from "./pricing";

const vat = { id: "vat", name: "VAT", percent: "16" };
const levy = { id: "levy", name: "Levy", percent: "2.5" };
const line = (price: number, quantity = "1", more = {}) => ({ price, quantity, ...more });

// Worked out by hand. The same sums in the database: packages/db/test/finance-pricing.db.test.ts.
describe("the price of a line", () => {
  it("is quantity times price less the discount, rounded once", () => {
    expect(lineAmount(line(333, "2.5"))).toBe(833n); // 832.5
    expect(lineAmount(line(999, "3", { discount: "12.5" }))).toBe(2622n); // 2,622.375
    expect(lineAmount(line(0, "7"))).toBe(0n);
    expect(lineAmount(line(1_000, "1", { discount: "100" }))).toBe(0n);
    expect(lineAmount(line(9_000_000_000_000, "1000"))).toBe(9_000_000_000_000_000n);
  });
});

describe("tax", () => {
  it("is added to a price or taken out of it", () => {
    expect(taxOf(10_000n, "16", false)).toBe(1_600n);
    expect(taxOf(11_600n, "16", true)).toBe(1_600n);
    expect(taxOf(1_000n, "2.5", true)).toBe(24n); // 24.39
  });

  it("is rounded once for each rate, and the lines share it to the cent (FIN-16)", () => {
    const three = [
      line(103, "1", { tax: vat }),
      line(103, "1", { tax: vat }),
      line(103, "1", { tax: vat }),
    ];
    const once = priceLines(three, false, "invoice");
    // 309 x 16% = 49.44; each line alone would be 16.48, so 48 in total.
    expect(once.tax).toBe(49);
    expect(once.lines.reduce((sum, l) => sum + l.tax, 0)).toBe(49);
    expect(once.total).toBe(358);
    expect(priceLines(three, false, "line").tax).toBe(48);
  });

  it("names every rate once, in the order of the lines", () => {
    const sum = priceLines(
      [
        line(10_000, "1", { tax: levy }),
        line(5_000),
        line(20_000, "1", { tax: vat }),
        line(400, "1", { tax: levy }),
      ],
      false,
      "invoice",
    );
    expect(sum.taxes).toEqual([
      { name: "Levy", percent: "2.5", on: 10_400, tax: 260 },
      { name: "VAT", percent: "16", on: 20_000, tax: 3_200 },
    ]);
    expect(sum).toMatchObject({ net: 35_400, tax: 3_460, total: 38_860 });
  });

  it("is taken as the supplier wrote it, also on a line that is only tax (FIN-66)", () => {
    const sum = priceLines(
      [
        line(10_000, "1", { tax: vat }),
        line(10_000, "1", { tax: vat, taxGiven: 1_601 }),
        line(0, "1", { tax: vat, taxGiven: 48_000 }),
        // Without a tax there is nothing it could be the amount of.
        line(500, "1", { taxGiven: 7 }),
      ],
      false,
      "invoice",
    );
    expect(sum.lines.map((l) => l.tax)).toEqual([1_600, 1_601, 48_000, 0]);
    expect(sum).toMatchObject({ net: 20_500, tax: 51_201, total: 71_701 });
  });

  it("does not change the total of prices that include it", () => {
    const sum = priceLines([line(11_600, "1", { tax: vat }), line(500)], true, "invoice");
    expect(sum).toMatchObject({ net: 10_500, tax: 1_600, total: 12_100 });
    expect(sum.taxes[0]?.on).toBe(10_000);
  });
});

describe("a part that comes back", () => {
  const sold = { quantity: "3", shown: 1_000, left: 1_000, tax: 160, taxLeft: 160, back: "0" };

  it("is the share of the line, and the last part takes what is left", () => {
    expect(creditPart(sold, { quantity: "1" }, false)).toEqual({ shown: 333, tax: 53, total: 386 });
    const rest = { ...sold, left: 334, taxLeft: 54, back: "2" };
    expect(creditPart(rest, { quantity: "1" }, false)).toEqual({ shown: 334, tax: 54, total: 388 });
  });

  it("can be an amount, with the tax inside when the prices include it", () => {
    expect(creditPart(sold, { amount: 500 }, true)).toEqual({ shown: 500, tax: 80, total: 500 });
  });

  it("is never more than what is left, and never nothing", () => {
    expect(creditPart(sold, { quantity: "4" }, false)).toBeNull();
    expect(creditPart(sold, { quantity: "" }, false)).toBeNull();
    expect(creditPart(sold, { quantity: "0" }, false)).toBeNull();
    expect(creditPart(sold, { amount: 1_001 }, false)).toBeNull();
    expect(creditPart({ ...sold, left: 0 }, { amount: 1 }, false)).toBeNull();
  });
});
