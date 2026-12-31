import { expect, test } from "vitest";
import { startOfLastFullMonth } from "./costs";

test("a month is over on its last day, also in February and at the end of a year", () => {
  expect(startOfLastFullMonth("2026-12-30")).toBe("2026-11-01");
  expect(startOfLastFullMonth("2026-12-31")).toBe("2026-12-01");
  expect(startOfLastFullMonth("2027-01-01")).toBe("2026-12-01");
  expect(startOfLastFullMonth("2028-02-28")).toBe("2028-01-01");
  expect(startOfLastFullMonth("2028-02-29")).toBe("2028-02-01");
});
