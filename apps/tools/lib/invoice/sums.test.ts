import type { Currency } from "@corex/core/money";
import { describe, expect, it } from "vitest";
import { digitsOf, MOST, readAmount, sums, type SumsInput, typedAmount } from "./sums";
import { amountInWords } from "./words";

const invoice = (part: Partial<SumsInput> = {}): SumsInput => ({
  currency: "USD",
  items: [],
  discount: { kind: "percent", value: "" },
  tax: { rate: "" },
  delivery: "",
  deposit: "",
  other: { on: false, rate: "" },
  ...part,
});
const item = (quantity: string, price: string, name = "Rice") => ({ name, quantity, price });

/** The same numbers every time, so that a fault can be found again. */
function random(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
}

/**
 * The second way of counting: everything in millionths of a cent, written out as digits,
 * and rounded by looking at the digits like a person on paper.
 */
function onPaper(typed: string): bigint {
  const [whole = "0", part = ""] = typed.split(".");
  return BigInt(whole + part.padEnd(6, "0"));
}
function roundedCents(exact: bigint, places: number): bigint {
  const digits = exact.toString().padStart(places + 1, "0");
  const cents = BigInt(digits.slice(0, -places));
  return "56789".includes(digits.charAt(digits.length - places)) ? cents + 1n : cents;
}

describe("TOOL-12: sums and rounding", () => {
  it("counts the invoice of the mock-up", () => {
    const result = sums(
      invoice({
        items: [item("40", "12.50"), item("40", "4.75"), item("80", "0.35")],
        discount: { kind: "percent", value: "5" },
        delivery: "15",
        deposit: "300",
        other: { on: true, rate: "185" },
      }),
    );
    expect(result).toEqual({
      amounts: [50000n, 19000n, 2800n],
      subtotal: 71800n,
      discount: 3590n,
      tax: 0n,
      delivery: 1500n,
      total: 69710n,
      deposit: 30000n,
      balance: 39710n,
      other: { currency: "LRD", amount: 12_896_350n },
      troubles: [],
    });
  });

  it("rounds half a cent up, for each line", () => {
    const amounts = (quantity: string, price: string) =>
      sums(invoice({ items: [item(quantity, price)] })).amounts[0];
    expect(amounts("0.5", "0.01")).toBe(1n);
    expect(amounts("0.499", "0.01")).toBe(0n);
    expect(amounts("1.005", "1.00")).toBe(101n); // 1.00 with floating point
    expect(amounts("3", "0.335".slice(0, 4))).toBe(99n);
    expect(amounts("0.333", "9.99")).toBe(333n);
  });

  it("takes tax after the discount and not on delivery", () => {
    const result = sums(
      invoice({
        items: [item("1", "100")],
        discount: { kind: "amount", value: "10" },
        tax: { rate: "7.5%" },
        delivery: "20",
      }),
    );
    expect(result.tax).toBe(675n);
    expect(result.total).toBe(11675n);
  });

  it("shows money to give back when the deposit is larger", () => {
    const result = sums(invoice({ items: [item("1", "10")], deposit: "12.50" }));
    expect(result.balance).toBe(-250n);
    expect(result.troubles).toEqual([]);
  });

  // 20,000 in eight parts, so that a slow machine finishes each of them in time.
  it.each([0, 1, 2, 3, 4, 5, 6, 7])("agrees with a second way of counting, part %i", (part) => {
    const next = random(20_261_225 + part);
    const typed = (whole: number, decimals: number) => {
      const places = next(decimals + 1);
      const part = places ? `.${String(next(10 ** places)).padStart(places, "0")}` : "";
      return `${next(whole)}${part}`;
    };
    for (let round = 0; round < 2_500; round += 1) {
      const items = Array.from({ length: 1 + next(6) }, () =>
        item(`${1 + next(500)}${next(2) ? `.${1 + next(999)}` : ""}`, typed(9000, 2)),
      );
      const rate = typed(100, 3);
      const tax = typed(100, 3);
      const input = invoice({
        currency: next(2) ? "USD" : "LRD",
        items,
        discount: { kind: "percent", value: rate },
        tax: { rate: tax },
        delivery: typed(300, 2),
        deposit: typed(5000, 2),
      });
      // Millionths of a unit times millionths of a dollar: 12 places, 10 behind the cent.
      const lines = items.map((i) => roundedCents(onPaper(i.quantity) * onPaper(i.price), 10));
      const subtotal = lines.reduce((a, b) => a + b, 0n);
      const discount = roundedCents(subtotal * onPaper(rate), 8);
      const taxed = roundedCents((subtotal - discount) * onPaper(tax), 8);
      const total = subtotal - discount + taxed + onPaper(input.delivery) / 10_000n;
      const result = sums(input);
      const own = {
        amounts: lines,
        subtotal,
        discount,
        tax: taxed,
        delivery: onPaper(input.delivery) / 10_000n,
        total,
        deposit: onPaper(input.deposit) / 10_000n,
        balance: total - onPaper(input.deposit) / 10_000n,
        other: null,
        troubles: [],
      };
      // Comparing as text first is quick; only a difference needs the slow, readable report.
      const written = (value: object) =>
        Object.entries(value)
          .map(([key, part]) => `${key} ${String(part)}`)
          .toSorted()
          .join();
      if (written(result) !== written(own)) expect({ round, ...result }).toEqual({ round, ...own });
    }
  });

  it("turns the total into the other currency, always at LRD for one US dollar", () => {
    const other = (currency: Currency, price: string, rate: string) =>
      sums(invoice({ currency, items: [item("1", price)], other: { on: true, rate } })).other;
    expect(other("USD", "697.10", "185.00")).toEqual({ currency: "LRD", amount: 12_896_350n });
    expect(other("LRD", "128,963.50", "185")).toEqual({ currency: "USD", amount: 69_710n });
    expect(other("LRD", "100", "192.5")).toEqual({ currency: "USD", amount: 52n });
  });
});

describe("TOOL-10: typed money", () => {
  it("reads what people type", () => {
    for (const [typed, cents] of [
      ["12.5", 1250n],
      ["12.50", 1250n],
      ["12", 1200n],
      ["12.", 1200n],
      [".5", 50n],
      ["007", 700n],
      ["1,234.56", 123456n],
      ["1 234 567", 123456700n],
      ["US$ 12.50", 1250n],
      ["$5", 500n],
      ["", null],
      ["  ", null],
      ["999,999,999.99", MOST],
    ] as const)
      expect(readAmount(typed, "USD"), typed).toBe(cents);
    expect(readAmount("L$14,500", "LRD")).toBe(1_450_000n);
  });

  it("refuses what could mean two things instead of guessing", () => {
    for (const typed of [
      "12,50",
      "0,500",
      "12 50",
      "1,234 567",
      "1 23",
      "1.234,50",
      "1,23,456",
      "-5",
      "12.505",
      "ten",
      ".",
      "1e3",
      "5 USD x",
    ])
      expect(readAmount(typed, "USD"), typed).toBe("bad");
    // Another currency is never read as this one.
    expect(readAmount("L$500", "USD")).toBe("bad");
    expect(readAmount("US$500", "LRD")).toBe("bad");
    expect(readAmount("1,000,000,000", "USD")).toBe("too-much");
  });

  it("names every box that must be put right", () => {
    const result = sums(
      invoice({
        items: [
          item("", "5"),
          item("0", "5"),
          item("2", ""),
          item("1", "5", " "),
          item("1", "", " "),
          item("9999999", "1"),
          item("1", "abc"),
        ],
        discount: { kind: "percent", value: "101" },
        tax: { rate: "x" },
        delivery: "1,1",
        deposit: "9999999999",
        other: { on: true, rate: "" },
      }),
    );
    expect(result.troubles).toEqual([
      { at: "quantity", item: 0, why: "empty" },
      { at: "quantity", item: 1, why: "zero" },
      { at: "price", item: 2, why: "empty" },
      { at: "name", item: 3, why: "empty" },
      { at: "quantity", item: 5, why: "too-much" },
      { at: "price", item: 6, why: "not-a-number" },
      { at: "discount", why: "too-much" },
      { at: "tax", why: "not-a-number" },
      { at: "delivery", why: "not-a-number" },
      { at: "deposit", why: "too-much" },
      { at: "rate", why: "empty" },
    ]);
    expect(sums(invoice({ items: [item("1", "", "")] })).troubles).toEqual([
      { at: "items", why: "empty" },
    ]);
  });

  it("does not take a sign alone for a price, nor a percentage for a quantity or a rate", () => {
    expect(sums(invoice({ items: [item("2", "$"), item("1", "5")] })).troubles).toEqual([
      { at: "price", item: 0, why: "empty" },
    ]);
    const odd = invoice({ items: [item("50%", "5")], other: { on: true, rate: "185%" } });
    expect(sums(odd).troubles).toEqual([
      { at: "quantity", item: 0, why: "not-a-number" },
      { at: "rate", why: "not-a-number" },
    ]);
  });

  it("stops at the largest amount, also in the other currency, and at a discount above the items", () => {
    const most = sums(invoice({ items: [item("1", "999,999,999.99")] }));
    expect(most.troubles).toEqual([]);
    expect(
      sums(invoice({ items: [item("1", "999,999,999.99")], delivery: "0.01" })).troubles,
    ).toEqual([{ at: "items", why: "too-much" }]);
    const other = sums(
      invoice({ items: [item("1", "6,000,000")], other: { on: true, rate: "185" } }),
    );
    expect(other.troubles).toEqual([{ at: "rate", why: "too-much" }]);
    expect(other.other).toBeNull();
    const cheap = sums(
      invoice({ items: [item("1", "5")], discount: { kind: "amount", value: "5.01" } }),
    );
    expect(cheap.troubles).toEqual([{ at: "discount", why: "too-much" }]);
    expect(cheap.total).toBe(0n);
  });

  it("writes amounts with thousands", () => {
    expect(digitsOf(123_456_789n)).toBe("1,234,567.89");
    expect(digitsOf(-5n)).toBe("\u22120.05");
    expect(typedAmount(123_456_789n)).toBe("1234567.89");
    expect(readAmount(typedAmount(MOST), "USD")).toBe(MOST);
  });
});

/** Turns the words back into cents, without any table of the code it tests. */
const VALUES: Record<string, number> = Object.fromEntries([
  ..."one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen"
    .split(" ")
    .map((word, i) => [word, i + 1] as const),
  ..."twenty thirty forty fifty sixty seventy eighty ninety"
    .split(" ")
    .map((word, i) => [word, (i + 2) * 10] as const),
  ["zero", 0],
]);
function countWords(words: string[]): bigint {
  let whole = 0n;
  let group = 0;
  for (const word of words) {
    if (word === "hundred") group *= 100;
    else if (word === "thousand" || word === "million") {
      whole += BigInt(group) * (word === "thousand" ? 1000n : 1_000_000n);
      group = 0;
    } else {
      const value = VALUES[word];
      if (value === undefined) throw new Error(`"${word}" is no number`);
      group += value;
    }
  }
  return whole + BigInt(group);
}
function readWords(text: string, currency: Currency): bigint {
  // Plain checks: `expect` is too slow for the many thousand amounts below.
  const must = (right: boolean) => {
    if (!right) throw new Error(`Badly written: ${text}`);
  };
  must(text.charAt(0) === text.charAt(0).toUpperCase());
  const name = currency === "USD" ? "US" : "Liberian";
  let cents = 0n;
  for (const part of text.split(" and ")) {
    const words = part.toLowerCase().split(/[\s-]+/);
    const unit = words.pop() ?? "";
    if (words.at(-1) === name.toLowerCase()) words.pop();
    const count = countWords(words);
    const [one, many, worth] = unit.startsWith("dollar")
      ? ["dollar", "dollars", 100n]
      : ["cent", "cents", 1n];
    must(unit === (count === 1n ? one : many));
    cents += count * (worth as bigint);
  }
  must(text.includes(name));
  return cents;
}

describe("TOOL-12: the amount in words", () => {
  it("says it the way people write it", () => {
    expect(amountInWords(39_710n, "USD")).toBe(
      "Three hundred ninety-seven US dollars and ten cents",
    );
    expect(amountInWords(1_450_000n, "LRD")).toBe(
      "Fourteen thousand five hundred Liberian dollars",
    );
    expect(amountInWords(101n, "USD")).toBe("One US dollar and one cent");
    expect(amountInWords(1n, "LRD")).toBe("One Liberian cent");
    expect(amountInWords(0n, "USD")).toBe("Zero US dollars");
    expect(amountInWords(MOST, "USD")).toBe(
      "Nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine US dollars and ninety-nine cents",
    );
  });

  it("can be turned back into the same number, in both currencies", () => {
    const next = random(1_225);
    const amounts = new Set<bigint>([0n, MOST]);
    for (let cents = 1n; cents <= 2_100n; cents += 1n) amounts.add(cents);
    // Every whole number of dollars up to 2,000, and both sides of every power of ten.
    for (let dollars = 1n; dollars <= 2_000n; dollars += 1n) amounts.add(dollars * 100n);
    for (let power = 1n; power <= MOST; power *= 10n)
      for (const near of [-1n, 0n, 1n]) amounts.add(power + near);
    for (let i = 0; i < 20_000; i += 1)
      amounts.add(BigInt(next(10 ** (1 + next(9)))) * 100n + BigInt(next(100)));
    for (const currency of ["USD", "LRD"] as const)
      for (const cents of amounts)
        if (readWords(amountInWords(cents, currency), currency) !== cents)
          throw new Error(`${cents} ${currency}: ${amountInWords(cents, currency)}`);
    expect(amounts.size).toBeGreaterThan(20_000);
  });
});
