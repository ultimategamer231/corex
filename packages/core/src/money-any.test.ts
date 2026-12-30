import { describe, expect, it } from "vitest";
import {
  ALL_CURRENCIES,
  amountText,
  convertAmount,
  divideRounded,
  formatAmount,
  isAnyCurrency,
  MAX_MINOR,
  parseAmount,
  multiplyAmount,
  percentOf,
  splitAmount,
} from "./money-any";

describe("FIN-15 any currency", () => {
  it("knows no, two and three decimals", () => {
    expect(parseAmount("1,250", "JPY")).toBe(1250n);
    expect(parseAmount("1,250.5", "USD")).toBe(125050n);
    expect(parseAmount("1,250.5", "KWD")).toBe(1250500n);
    expect(formatAmount(1250n, "JPY")).toBe("¥1,250");
    expect(formatAmount(125050, "USD")).toBe("US$1,250.50");
    expect(formatAmount(1250500, "KWD")).toBe("KWD\u00a01,250.500");
    expect(formatAmount(-500, "LRD")).toBe("-L$5.00");
    expect(formatAmount(5, "USD")).toBe("US$0.05");
  });

  it("refuses decimals the currency does not have", () => {
    expect(() => parseAmount("12.5", "JPY")).toThrow(/no decimals/);
    expect(() => parseAmount("12.345", "USD")).toThrow(/at most 2/);
    expect(() => parseAmount("12.3456", "KWD")).toThrow(/at most 3/);
  });

  it.each(["", "abc", "1.2.3", "--5", "1e5", "0x10", ".5"])("refuses %j", (text) => {
    expect(() => parseAmount(text, "USD")).toThrow();
  });

  it("reads and writes numbers the way of the country", () => {
    const comma = { thousands: ".", decimal: "," };
    expect(parseAmount("1.250,50", "EUR", comma)).toBe(125050n);
    // A sign for thousands is not a decimal sign: this would be a hundred times too much.
    expect(() => parseAmount("12,50", "USD")).toThrow();
    expect(() => parseAmount("12.50", "EUR", comma)).toThrow();
    expect(parseAmount("12,50,000", "INR")).toBe(125000000n);
    expect(amountText(125050, "EUR", comma)).toBe("1.250,50");
  });

  it("keeps the largest amount exact and refuses one more", () => {
    const text = amountText(MAX_MINOR, "USD");
    expect(parseAmount(text, "USD")).toBe(MAX_MINOR);
    expect(Number(MAX_MINOR).toString()).toBe(MAX_MINOR.toString());
    expect(() => parseAmount("90071992547409.92", "USD")).toThrow(/too large/);
  });

  it("lists every currency once", () => {
    expect(new Set(ALL_CURRENCIES.map((c) => c.code)).size).toBe(ALL_CURRENCIES.length);
    expect(isAnyCurrency("LRD")).toBe(true);
    expect(isAnyCurrency("XXX")).toBe(false);
  });
});

describe("changing an amount into another currency", () => {
  it("uses the rate the way people say it", () => {
    const spoken = { rate: "184.5", divides: true };
    // L$ 35,000.00 at 184.50 for one US dollar is 189.7018...
    expect(convertAmount(3_500_000, "LRD", "USD", spoken)).toBe(18_970n);
    expect(convertAmount(18_970, "USD", "LRD", { rate: "184.5", divides: false })).toBe(3_499_965n);
    expect(convertAmount(1_000, "JPY", "USD", { rate: "0.0064", divides: false })).toBe(640n);
    expect(convertAmount(1_000, "KWD", "USD", { rate: "3.25", divides: false })).toBe(325n);
    expect(convertAmount(100, "USD", "USD", spoken)).toBe(100n);
    expect(() => convertAmount(1, "LRD", "USD", { rate: "0", divides: true })).toThrow(/zero/);
  });

  it("rounds half away from zero, also below zero", () => {
    expect(divideRounded(5n, 10n)).toBe(1n);
    expect(divideRounded(-5n, 10n)).toBe(-1n);
    expect(divideRounded(4n, 10n)).toBe(0n);
    expect(percentOf(50, "13")).toBe(7n);
    expect(multiplyAmount(333, "1.5")).toBe(500n);
    expect(multiplyAmount(2_250, "2")).toBe(4_500n);
    expect(percentOf(-50, "13")).toBe(-7n);
    expect(percentOf(1000, "7.25")).toBe(73n);
  });
});

describe("FIN-16 parts add up to the total", () => {
  it("gives the leftover cents to the parts that lost most, the first one when equal", () => {
    expect(splitAmount(100, [1, 1, 1])).toEqual([34n, 33n, 33n]);
    expect(splitAmount(200, [1, 1, 1])).toEqual([67n, 67n, 66n]);
    expect(splitAmount(-100, [1, 1, 1])).toEqual([-34n, -33n, -33n]);
    expect(splitAmount(100, [1, 2, 4])).toEqual([14n, 29n, 57n]);
    expect(splitAmount(1, [0, 5, 5])).toEqual([0n, 1n, 0n]);
    expect(splitAmount(0, [0, 0])).toEqual([0n, 0n]);
    expect(() => splitAmount(1, [0, 0])).toThrow();
    expect(() => splitAmount(1, [2, -1])).toThrow();
  });

  it("adds up for a million random splits", () => {
    let seed = 20261230;
    const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff);
    let wrong = 0;
    for (let i = 0; i < 1_000_000; i++) {
      const total = BigInt(next() - 0x3fffffff);
      const weights = Array.from({ length: (next() % 5) + 1 }, () => BigInt(next() % 100_000));
      weights[0] = (weights[0] ?? 0n) + 1n;
      if (splitAmount(total, weights).reduce((a, b) => a + b, 0n) !== total) wrong++;
    }
    expect(wrong).toBe(0);
  }, 60_000);
});
