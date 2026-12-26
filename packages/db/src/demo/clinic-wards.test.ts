import { describe, expect, it } from "vitest";
import { CARE } from "./clinic-ward-care.ts";
import { checkTimes } from "./clinic-wards.ts";

const MINUTE = 60_000;

describe("the vital signs of the demo's wards", () => {
  it("are never late, at whatever minute the demo is rebuilt", () => {
    const shortest = Math.min(...Object.values(CARE).map((care) => care?.every ?? 24));
    const opened = Date.parse("2026-12-25T07:40:00Z");
    // From half an hour after the patient came until two days later.
    for (let minutes = 30; minutes <= 48 * 60; minutes += 1) {
      const now = opened + minutes * MINUTE;
      const times = checkTimes(opened, now - 40 * MINUTE);
      const last = times.at(-1) ?? 0;
      expect(last + shortest * 60 * MINUTE, `${minutes} minutes`).toBeGreaterThan(now);
      expect(last).toBeLessThanOrEqual(now);
      expect([...times].sort((a, b) => a - b)).toEqual(times);
      expect(times.length === 1 || times[0] === opened).toBe(true);
    }
  });
});
