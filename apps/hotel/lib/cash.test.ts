import { describe, expect, it } from "vitest";
import { readNotes, takingOf, worth } from "./cash";

describe("the cash box", () => {
  it("adds notes and coins in cents", () => {
    expect(worth({ 100: 2, 20: 3, coins: 75 })).toBe(26075);
    expect(worth({})).toBe(0);
  });

  it("reads the form, and refuses what is not a whole number", () => {
    expect(readNotes({ "USD-100": "2", "LRD-1000": " 52 ", "USD-5": "0", "USD-1": "" })).toEqual({
      USD: { 100: 2 },
      LRD: { 1000: 52 },
    });
    expect(readNotes({ "USD-100": "2.5" })).toBeNull();
    expect(readNotes({ "USD-100": "-1" })).toBeNull();
  });

  it("never adds two currencies", () => {
    const list = [
      { part: "received", method: "cash", currency: "USD", amount_minor: 5000 },
      { part: "refund", method: "cash", currency: "USD", amount_minor: -1000 },
      { part: "received", method: "bank", currency: "USD", amount_minor: 700 },
      { part: "received", method: "cash", currency: "LRD", amount_minor: 99999 },
    ];
    expect(takingOf(list, "USD")).toBe(4700);
    expect(takingOf(list, "USD", { method: "cash" })).toBe(4000);
    expect(takingOf(list, "USD", { part: "received" })).toBe(5700);
  });
});
