import { fontOf, type FontFile } from "./fonts";
import type { Item } from "./page";
import type { Path } from "./path";

export type TextItem = Extract<Item, { kind: "text" }>;

/** Every letter of a text with its place from the start of the line, and its scale. */
export function eachLetter(
  item: TextItem,
  step: (letter: {
    file: FontFile;
    glyph: number;
    x: number;
    scale: number;
    outline: Path;
  }) => void,
) {
  for (const run of item.shaped.runs) {
    const font = fontOf(run.file);
    if (!font) continue;
    const scale = item.style.size / font.em;
    run.glyphs.forEach((glyph, i) => {
      const outline = font.outline(glyph);
      if (outline.length) step({ file: run.file, glyph, x: run.xs[i] ?? 0, scale, outline });
    });
  }
}
