import { describe, expect, it } from "vitest";
import { tourPlace } from "./tour-position";

const card = { width: 360, height: 280 };

describe("tour card position", () => {
  it("sits beside a sidebar entry and points at it", () => {
    const place = tourPlace({ left: 12, top: 560, width: 216, height: 44 }, card, {
      width: 1440,
      height: 900,
    });
    expect(place.left).toBe(246);
    expect(place.arrow?.side).toBe("left");
    expect(place.top + (place.arrow?.offset ?? 0)).toBeCloseTo(582);
  });

  it("stays on the screen for entries at the very top and bottom", () => {
    for (const top of [0, 850]) {
      const place = tourPlace({ left: 12, top, width: 216, height: 44 }, card, {
        width: 1440,
        height: 900,
      });
      expect(place.top).toBeGreaterThanOrEqual(16);
      expect(place.top + card.height).toBeLessThanOrEqual(884);
    }
  });

  it("goes above the bottom bar and below the top bar on a phone", () => {
    const view = { width: 390, height: 844 };
    const phone = { width: 358, height: 300 };
    const above = tourPlace({ left: 234, top: 780, width: 78, height: 64 }, phone, view);
    expect(above).toMatchObject({ left: 16, arrow: { side: "bottom" } });
    expect(above.top + phone.height).toBeLessThan(780);
    const below = tourPlace({ left: 12, top: 4, width: 200, height: 44 }, phone, view);
    expect(below).toMatchObject({ left: 16, top: 66, arrow: { side: "top" } });
  });

  it("is centered when there is nothing to point at", () => {
    expect(tourPlace(null, card, { width: 1000, height: 800 })).toEqual({
      left: 320,
      top: 260,
      arrow: null,
    });
  });
});
