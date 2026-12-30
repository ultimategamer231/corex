import { describe, expect, it } from "vitest";
import { words } from "@/words";
import { type HandLine, handWork } from "./hand-entry";

const E = words.closing.hand.errors;
const line = (key: string, l: Partial<HandLine>): HandLine => ({
  key,
  account: "a",
  debit: "",
  credit: "",
  memo: "",
  ...l,
});

describe("an entry by hand", () => {
  it("becomes the lines of the books, without the empty ones", () => {
    const work = handWork(
      [
        line("1", { debit: "1,250.50", memo: " Rent of June " }),
        line("2", { account: "b", credit: "1250.5" }),
        line("3", { account: "" }),
      ],
      "USD",
      "LR",
    );
    expect(work.problems.size).toBe(0);
    expect(work.booked).toEqual([
      { account: "a", debit: 125_050, memo: "Rent of June" },
      { account: "b", credit: 125_050 },
    ]);
    expect([work.debit, work.credit]).toEqual([125_050, 125_050]);
  });

  it("says what is missing in a line", () => {
    const work = handWork(
      [
        line("1", { account: "", debit: "5" }),
        line("2", { debit: "five 5" }),
        line("3", {}),
        line("4", { debit: "5", credit: "5" }),
        line("5", { memo: "Only a note", account: "" }),
      ],
      "USD",
      "LR",
    );
    expect(Object.fromEntries(work.problems)).toEqual({
      1: E.account,
      2: E.amount,
      3: E.side,
      4: E.side,
      5: E.account,
    });
    expect(work.booked).toEqual([]);
  });

  it("reads amounts the way the country writes them", () => {
    const { booked } = handWork([line("1", { debit: "1.250,50" })], "EUR", "DE");
    expect(booked).toEqual([{ account: "a", debit: 125_050 }]);
  });
});
