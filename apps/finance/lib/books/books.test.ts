import { describe, expect, it } from "vitest";
import { addAnswer, type Answer, EMPTY, type Month, type Overview } from "./copy";
import { monthsToRead, profit } from "./profit";

const answer = (entries: Answer["entries"]): Answer => ({
  last: 99,
  currency: "USD",
  accounts: [
    ["cash", "1001", "Cash box", "asset", "money"],
    ["owed", "1200", "Customers who owe us", "asset", "owed_to_us"],
    ["sales", "4000", "Sales", "income", "sales"],
    ["rent", "6100", "Rent", "cost", "running"],
  ],
  entries,
});
const FIRST = answer([
  [
    1,
    "2026-11-10",
    "normal",
    "money",
    "Rent",
    [
      [3, 500, 0],
      [0, -500, 0],
    ],
  ],
  // An invoice of 300 counts at once on invoice basis, and when it is paid on paid basis.
  [
    2,
    "2026-11-20",
    "normal",
    "sales_invoice",
    "Invoice 1",
    [
      [1, 300, 0],
      [2, -300, 1],
    ],
  ],
  [
    3,
    "2026-12-05",
    "normal",
    "money",
    null,
    [
      [0, 300, 0],
      [1, -300, 0],
    ],
    [[2, -300]],
  ],
]);
const SECOND = answer([
  [
    4,
    "2026-11-25",
    "normal",
    "money",
    null,
    [
      [0, 70, 0],
      [2, -70, 0],
    ],
  ],
]);

function keep(...answers: Answer[]): [Overview, Map<string, Month>] {
  let book = EMPTY;
  const months = new Map<string, Month>();
  for (const a of answers) {
    const next = addAnswer(book, a);
    book = next.overview;
    for (const [m, e] of next.months) months.set(m, [...(months.get(m) ?? []), ...e]);
  }
  return [book, months];
}
const of = (from: string, to: string, basis: "billed" | "paid") => {
  const [book, months] = keep(FIRST, SECOND);
  return profit(book, months, from, to, basis).map((r) => [r.account, r.amount]);
};

describe("the copy of the books on a device", () => {
  it("gives the profit of whole months from the totals, on both bases", () => {
    expect(of("2026-11-01", "2026-11-30", "billed")).toEqual([
      ["sales", 370],
      ["rent", 500],
    ]);
    expect(of("2026-11-01", "2026-11-30", "paid")).toEqual([
      ["sales", 70],
      ["rent", 500],
    ]);
    expect(of("2026-11-01", "2026-12-31", "paid")).toEqual([
      ["sales", 370],
      ["rent", 500],
    ]);
  });

  it("reads the entries only of months that are cut in the middle", () => {
    const [book] = keep(FIRST);
    expect(monthsToRead(book, "2026-11-01", "2026-12-31")).toEqual([]);
    expect(monthsToRead(book, "2026-11-15", "2026-12-31")).toEqual(["2026-11"]);
    expect(of("2026-11-15", "2026-11-24", "billed")).toEqual([["sales", 300]]);
    expect(of("2026-11-15", "2026-12-04", "paid")).toEqual([["sales", 70]]);
  });

  it("changes nothing when an answer arrives twice, and notices a missing entry", () => {
    expect(keep(FIRST, FIRST, SECOND)).toEqual(keep(FIRST, SECOND));
    expect(() => addAnswer(EMPTY, SECOND)).toThrow("Entry 1 is missing");
  });
});
