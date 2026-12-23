import { describe, expect, it, vi } from "vitest";

vi.mock("./org", () => ({ getSettings: vi.fn() }));
const { resultText } = await import("./highschool");

const s = (passed: boolean | null, complete = true) => ({ passed, complete });

describe("the result on a report card", () => {
  it("counts the subjects passed", () => {
    expect(resultText([s(true), s(true)])).toBe("Passed all 2 subjects");
    expect(resultText([s(true), s(false)])).toBe("Passed 1 of 2 subjects");
    expect(resultText([s(false)])).toBe("Passed 0 of 1 subject");
    expect(resultText([s(true)])).toBe("Passed 1 subject");
  });

  it("does not call a semester passed before every grade is in", () => {
    expect(resultText([s(true, false), s(true)])).toBe("Passing all 2 subjects so far");
    expect(resultText([s(true), s(null, false)])).toBe("Passing 1 subject so far");
    expect(resultText([s(null, false)])).toBeNull();
  });
});
