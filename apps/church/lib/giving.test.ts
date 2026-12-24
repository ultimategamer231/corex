import { describe, expect, it } from "vitest";
import {
  amounts,
  correctionDetail,
  correctionTitle,
  differentWords,
  type Gift,
  lookTwice,
  sumLines,
} from "./giving";
import { countedLines } from "./giving-form";

const TITHES = "11111111-1111-4111-8111-111111111111";
const types = [{ id: TITHES, name: "Tithes", active: true }];

describe("sums of money", () => {
  it("CHU-07 never puts Liberian and US dollars in one number", () => {
    const lines = { [`${TITHES}:USD`]: 2500, "b:USD": 100, [`${TITHES}:LRD`]: 40_000 };
    expect(sumLines(lines, "USD")).toBe(2600);
    expect(sumLines(lines, "LRD")).toBe(40_000);
    expect(
      amounts([
        { currency: "USD", amount: 2500 },
        { currency: "LRD", amount: 40_000 },
        { currency: "USD", amount: 100 },
      ]),
    ).toBe("L$400.00 and US$26.00");
    expect(amounts([{ currency: "USD", amount: 0 }])).toBe("");
  });

  it("reads a count, and says when a field is not an amount", () => {
    const form = new FormData();
    form.set("day", "x");
    form.set(`count:${TITHES}:LRD`, " 48,500 ");
    form.set(`count:${TITHES}:USD`, "");
    expect(countedLines(form)).toEqual({ lines: { [`${TITHES}:LRD`]: 4_850_000 }, wrong: false });
    form.set(`count:${TITHES}:USD`, "-5");
    expect(countedLines(form).wrong).toBe(true);
    form.set(`count:${TITHES}:USD`, "5.125");
    expect(countedLines(form).wrong).toBe(true);
  });
});

describe("words", () => {
  it("names the lines that are not the same without an amount", () => {
    expect(differentWords([`${TITHES}:USD`, "gone:LRD"], types)).toBe(
      "Tithes in US dollars, Another type in Liberian dollars",
    );
  });

  it("describes a correction with and without a name", () => {
    const c = { about: "2026-12-13", type: "Tithes", currency: "LRD", amount_minor: -50_000 };
    expect(correctionTitle(c)).toBe("13 Dec, tithes: L$500.00 less");
    expect(correctionTitle({ ...c, amount_minor: 100 })).toBe("13 Dec, tithes: L$1.00 more");
    expect(correctionDetail({ kind: "envelope", name: null, changes_total: false })).toBe(
      "An envelope. The count stays the same.",
    );
    expect(correctionDetail({ kind: "payment", name: "Grace Toe", changes_total: true })).toBe(
      "A payment of Grace Toe.",
    );
  });
});

describe("envelopes that look written down twice", () => {
  const gift = (id: string, change: Partial<Gift> = {}) =>
    ({
      id,
      member_id: "grace",
      name: "Grace Toe",
      given_on: "2026-12-20",
      type_id: TITHES,
      currency: "USD",
      amount_minor: 2000,
      status: "confirmed",
      ...change,
    }) as Gift;

  it("finds the same person, type and amount", () => {
    expect([...lookTwice([gift("a"), gift("b"), gift("c", { amount_minor: 1 })])]).toEqual([
      "a",
      "b",
    ]);
    const visitor = { member_id: null, name: "A visitor " };
    expect(lookTwice([gift("a", visitor), gift("b", { ...visitor, name: "a visitor" })]).size).toBe(
      2,
    );
  });

  it("ignores cancelled ones and other currencies", () => {
    expect(
      lookTwice([gift("a"), gift("b", { status: "cancelled" }), gift("c", { currency: "LRD" })])
        .size,
    ).toBe(0);
  });
});
