// Photos on pages: one, two or four on a page, always as large as they fit (TOOL-16, TOOL-17).
import { drawMark } from "../draw/mark";
import { Sheet } from "../draw/layout";
import type { Draw } from "../draw/drawing";
import type { Picture } from "../draw/page";

export type Paper = "a4" | "letter" | "photo";
export type Margin = "none" | "small" | "wide";
export type PhotoLook = { paper: Paper; margin: Margin; each: "1" | "2" | "4" };
export const firstLook: PhotoLook = { paper: "a4", margin: "small", each: "1" };

/** Points of a page at 96 for each inch, upright. */
const papers = { a4: { w: 793.7, h: 1122.52 }, letter: { w: 816, h: 1056 } };
const margins: Record<Margin, number> = { none: 0, small: 32, wide: 64 };
/** The place of the Corex line, below the photos. */
const LINE = 40;
const GAP = 24;
/** A page as large as its photo is this wide on its shorter side. */
const PHOTO_SIDE = 794;

type Size = { w: number; h: number };
const fit = (photo: Size, into: Size) => Math.min(into.w / photo.w, into.h / photo.h);

/** How the places of a page can stand. */
const grids: Record<PhotoLook["each"], { columns: number; rows: number; wide: boolean }[]> = {
  "1": [
    { columns: 1, rows: 1, wide: false },
    { columns: 1, rows: 1, wide: true },
  ],
  "2": [
    { columns: 1, rows: 2, wide: false },
    { columns: 2, rows: 1, wide: true },
  ],
  "4": [
    { columns: 2, rows: 2, wide: false },
    { columns: 2, rows: 2, wide: true },
  ],
};

/** One page with its photos. The page lies on its side when they become larger that way. */
export function photoPage(photos: Size[], { paper, margin, each }: PhotoLook, line: boolean) {
  const edge = margins[margin];
  const below = line ? Math.max(edge, LINE) : edge;
  const [first] = photos;
  if (paper === "photo" && each === "1" && first) {
    const scale = PHOTO_SIDE / Math.min(first.w, first.h);
    const [w, h] = [first.w * scale, first.h * scale];
    return { w: w + 2 * edge, h: h + edge + below, places: [{ x: edge, y: edge, w, h }] };
  }
  const sheet = papers[paper === "letter" ? "letter" : "a4"];
  const [best] = grids[each]
    .map(({ columns, rows, wide }) => {
      const [w, h] = wide ? [sheet.h, sheet.w] : [sheet.w, sheet.h];
      const cell = {
        w: (w - 2 * edge - (columns - 1) * GAP) / columns,
        h: (h - edge - below - (rows - 1) * GAP) / rows,
      };
      const places = photos.map((photo, i) => {
        const scale = fit(photo, cell);
        const [pw, ph] = [photo.w * scale, photo.h * scale];
        const [column, row] = [i % columns, Math.floor(i / columns)];
        return {
          x: edge + column * (cell.w + GAP) + (cell.w - pw) / 2,
          y: edge + row * (cell.h + GAP) + (cell.h - ph) / 2,
          w: pw,
          h: ph,
        };
      });
      return { w, h, places, covered: places.reduce((sum, p) => sum + p.w * p.h, 0) };
    })
    // The upright page stays when both are the same.
    .sort((a, b) => b.covered - a.covered);
  if (!best) throw new Error("no-page");
  return { w: best.w, h: best.h, places: best.places };
}

export function photoPages(photos: Picture[], look: PhotoLook, line: boolean): Draw {
  const each = look.paper === "photo" ? 1 : Number(look.each);
  return (report) => {
    const pages = [];
    for (let at = 0; at < photos.length; at += each) {
      const group = photos.slice(at, at + each);
      const { w, h, places } = photoPage(
        group.map((photo) => ({ w: photo.width, h: photo.height })),
        look.paper === "photo" ? { ...look, each: "1" } : look,
        line,
      );
      const sheet = new Sheet(w, h, report);
      group.forEach((picture, i) => {
        const place = places[i];
        if (place) sheet.items.push({ kind: "image", picture, ...place });
      });
      if (line) drawMark(sheet, { bottom: 12 });
      pages.push(sheet.page());
    }
    return pages;
  };
}
