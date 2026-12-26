import { DEMOS } from "@corex/core/demo";
import { afterEach, describe, expect, it, vi } from "vitest";
import { story } from "./hotel.ts";
import { seededRandom } from "./random.ts";
import { addDays, day } from "./seed.ts";

const users = Object.fromEntries(
  [...DEMOS.hotel.accounts, ...DEMOS.hotel.staff].map((a) => [a.slug, `user-${a.slug}`]),
);

afterEach(() => {
  vi.useRealTimers();
});

describe("the story of the sample hotel", () => {
  // The demo is rebuilt every night. Events are put on weekdays, so whether the story fits
  // depends on the day it is built: every weekday, nine times, over the ends of two months.
  it("starts with setting up the house, on any day", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let offset = 0; offset < 63; offset++) {
      vi.setSystemTime(`${addDays("2026-12-26", offset)}T02:00:00Z`);
      const { steps } = story({ schema: "demo_hotel", users, random: seededRandom(offset) });
      const ready = steps.findLastIndex((s) => /\.save_(hall|event_package)\(/.test(s.run));
      const used = steps.findIndex(
        (s) => !/\.save_(extra|menu_item|hall|event_package)\(/.test(s.run),
      );
      expect(ready, day()).toBeGreaterThan(0);
      expect(used, day()).toBe(ready + 1);
    }
  }, 60_000);
});
