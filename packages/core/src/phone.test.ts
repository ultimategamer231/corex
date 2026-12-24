import { describe, expect, it } from "vitest";
import { formatPhone, phoneE164 } from "./phone";

describe("phoneE164", () => {
  it("reads the ways people write a Liberian number", () => {
    for (const text of ["0770001234", "770001234", "+231 77 000 1234", "00231-77-000-1234"])
      expect(phoneE164(text)).toBe("+231770001234");
  });

  it("keeps other countries and refuses what is not a number", () => {
    expect(phoneE164("+1 (202) 555-0143")).toBe("+12025550143");
    for (const text of ["", null, "abc", "12", "+0770001234", "+1234567890123456"])
      expect(phoneE164(text)).toBeNull();
  });

  it("writes numbers in groups", () => {
    expect(formatPhone("+231770001234")).toBe("+231 77 000 1234");
    expect(formatPhone("+12025550143")).toBe("+12025550143");
    expect(formatPhone(null)).toBe("");
  });
});
