import { describe, expect, it } from "vitest";
import { scaleFor } from "./scale";

describe("the lines of a chart", () => {
  it("are round figures and reach over the highest bar", () => {
    expect(scaleFor(189)).toEqual({ top: 200, steps: [0, 50, 100, 150, 200] });
    expect(scaleFor(200).top).toBe(200);
    for (const max of [1, 7, 99, 101, 5_430, 18_930_000, 7.5e12]) {
      const { top, steps } = scaleFor(max);
      expect(top).toBeGreaterThanOrEqual(max);
      expect(steps.length).toBeLessThanOrEqual(5);
    }
    expect(scaleFor(0).steps).toEqual([0]);
  });
});
