import { expect, it } from "vitest";
import { contrast, darkEnough, inkOn } from "./paper-colors";

it("keeps every color a client can choose readable", () => {
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
  const steps = Array.from({ length: 18 }, (_x, i) => (i * 15).toString(16).padStart(2, "0"));
  for (const r of steps)
    for (const g of steps)
      for (const b of steps) {
        const color = `#${r}${g}${b}`;
        expect(contrast(color, inkOn(color)), color).toBeGreaterThanOrEqual(4.5);
        expect(contrast(darkEnough(color), "#ffffff"), color).toBeGreaterThanOrEqual(4.5);
      }
  expect(darkEnough("#2c2f8f")).toBe("#2c2f8f");
});
