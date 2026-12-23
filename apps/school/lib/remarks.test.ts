import { describe, expect, it } from "vitest";
import { remarkChanges } from "./remarks";

describe("remarks of a class", () => {
  const saved = new Map([
    ["a", "Well done."],
    ["b", null],
    ["c", "Two\nlines"],
    ["d", "Stays"],
  ]);

  it("saves only what changed, and only for students of the class", () => {
    const form = {
      remark_a: " Well done. ",
      remark_b: "Good work.",
      remark_c: "Two\r\nlines",
      remark_other: "Not in this class",
    };
    expect(remarkChanges(form, saved)).toEqual({
      changed: [{ student: "b", remark: "Good work." }],
      emptied: 0,
    });
  });

  it("counts saved remarks that were cleared", () => {
    expect(remarkChanges({ remark_a: "", remark_b: " " }, saved)).toEqual({
      changed: [],
      emptied: 1,
    });
  });
});
