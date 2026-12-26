// For tests only: the letters from disk, and a PDF read back by another program (pdf.js).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { addFont, chain, type FontFile, fontPath } from "./fonts";
import type { Page } from "./page";

export const allFonts = [...new Set(Object.values(chain).flat())] satisfies FontFile[];

export function fontsFromDisk() {
  for (const file of allFonts) {
    const data = readFileSync(join(process.cwd(), "public", fontPath(file)));
    addFont(file, data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  }
}

export type ReadText = { text: string; x: number; y: number; w: number; size: number };

/** Every line of text in the file, in the order in which a program finds it. */
export async function readPdf(file: Uint8Array) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await getDocument({ data: file.slice(), verbosity: 0 }).promise;
  const pages: { w: number; h: number; items: ReadText[]; text: string }[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    // Where things are seen, also on a page that is turned or does not begin at zero.
    const view = page.getViewport({ scale: 1 });
    const { width, height } = view;
    const { items } = await page.getTextContent();
    const found = items.flatMap((item) => {
      if (!("str" in item)) return [];
      const [x, y] = view.convertToViewportPoint(
        Number(item.transform[4]),
        Number(item.transform[5]),
      ) as [number, number];
      return [
        {
          text: item.str,
          x: x / 0.75,
          y: y / 0.75,
          w: item.width / 0.75,
          size: item.height / 0.75,
        },
      ];
    });
    pages.push({
      w: width / 0.75,
      h: height / 0.75,
      items: found.filter((item) => item.text.trim()),
      text: items
        .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : ""))
        .join(""),
    });
  }
  const { info } = await pdf.getMetadata();
  return { pages, info: info as Record<string, unknown> };
}

/** Lines that run over each other or over the edge of the page. */
export function faults(page: Page): string[] {
  const found: string[] = [];
  const spots = page.items.flatMap((item) => (item.kind === "text" && !item.turned ? [item] : []));
  spots.forEach((a, i) => {
    const [left, right] = [a.x, a.x + a.shaped.width];
    if (left < -0.5 || right > page.w + 0.5 || a.y > page.h || a.y - a.style.size * 0.7 < 0)
      found.push(`over the edge: ${a.text}`);
    for (const b of spots.slice(i + 1)) {
      const across = Math.min(right, b.x + b.shaped.width) - Math.max(left, b.x);
      // The body of the letters, from the baseline up to a small letter.
      const down =
        Math.min(a.y, b.y) - Math.max(a.y - a.style.size * 0.52, b.y - b.style.size * 0.52);
      if (across > 0.8 && down > 0.8) found.push(`"${a.text}" and "${b.text}"`);
    }
  });
  return found;
}
