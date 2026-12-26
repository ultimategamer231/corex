import { expect, it } from "vitest";
import { firstLook, type PhotoLook, photoPage } from "./photos";

const upright = { w: 3000, h: 4000 };
const wide = { w: 4000, h: 3000 };
const card = { w: 856, h: 540 };

const looks: PhotoLook[] = (["a4", "letter", "photo"] as const).flatMap((paper) =>
  (["none", "small", "wide"] as const).flatMap((margin) =>
    (["1", "2", "4"] as const).map((each) => ({ paper, margin, each })),
  ),
);

it("keeps every photo whole, in its shape, on the page and apart (TOOL-16)", () => {
  for (const look of looks)
    for (const line of [true, false])
      for (const kinds of [[upright], [wide], [card], [upright, wide, card, upright]]) {
        const count = look.paper === "photo" ? 1 : Number(look.each);
        const photos = kinds.slice(0, count);
        const page = photoPage(
          photos,
          look.paper === "photo" ? { ...look, each: "1" } : look,
          line,
        );
        const words = JSON.stringify({ look, line, photos });
        expect(page.places, words).toHaveLength(photos.length);
        page.places.forEach((place, i) => {
          const photo = photos[i] ?? upright;
          expect(place.w / place.h, words).toBeCloseTo(photo.w / photo.h, 3);
          expect(place.x, words).toBeGreaterThanOrEqual(-0.01);
          expect(place.y, words).toBeGreaterThanOrEqual(-0.01);
          expect(place.x + place.w, words).toBeLessThanOrEqual(page.w + 0.01);
          // The Corex line never stands on a photo (TOOL-22).
          expect(place.y + place.h, words).toBeLessThanOrEqual(page.h - (line ? 40 : 0) + 0.01);
          for (const other of page.places.slice(i + 1))
            expect(
              place.x + place.w <= other.x ||
                other.x + other.w <= place.x ||
                place.y + place.h <= other.y,
              words,
            ).toBe(true);
        });
      }
});

it("lays the page on its side for a wide photo, and stacks the two sides of a card", () => {
  const one = photoPage([wide], firstLook, true);
  expect(one.w).toBeGreaterThan(one.h);
  expect(photoPage([upright], firstLook, true).h).toBeGreaterThan(one.h);
  const both = photoPage([card, card], { ...firstLook, each: "2" }, true);
  expect(both.h).toBeGreaterThan(both.w);
  expect(both.places[1]?.y).toBeGreaterThan(both.places[0]?.y ?? 0);
});
