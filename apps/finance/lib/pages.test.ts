import { describe, expect, it } from "vitest";
import { numbersFor, pageFrom, pageOf, rangeOf } from "./pages";

const list = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("pages of ten (FIN-94)", () => {
  it.each([10, 11, 1001])("shows each of %i rows once and never more than ten", (n) => {
    const pages = Math.ceil(n / 10);
    const seen = list(pages).map((i) => pageOf(list(n), i + 1));
    expect(Math.max(...seen.map((p) => p.length))).toBe(10);
    expect(seen.flat()).toEqual(list(n));
  });

  it("shows the last page when rows are gone, and page 1 for anything odd", () => {
    expect(pageOf(list(11), 9)).toEqual([10]);
    expect(pageOf([], 3)).toEqual([]);
    for (const odd of [undefined, "0", "-1", "1.5", "abc", "9999999999"])
      expect(pageFrom(odd), odd).toBe(1);
    expect(pageFrom(["3", "4"])).toBe(3);
    expect(rangeOf(2)).toEqual([10, 19]);
  });

  it("keeps the row of numbers short", () => {
    expect(numbersFor(1, 1)).toEqual([1]);
    expect(numbersFor(1, 3)).toEqual([1, 2, 3]);
    expect(numbersFor(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(numbersFor(50, 101)).toEqual([1, "gap", 49, 50, 51, "gap", 101]);
    expect(numbersFor(101, 101)).toEqual([1, "gap", 100, 101]);
  });
});
