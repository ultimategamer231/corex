import { prepare } from "../draw/drawing";
import { Sheet } from "../draw/layout";
import { drawMark } from "../draw/mark";
import type { Page } from "../draw/page";
import { pagesToPdf } from "../draw/pdf";

/** The Corex line by itself, to be put below pages that were made somewhere else (TOOL-22). */
export const LINE = { w: 280, h: 30 } as const;

export async function linePage(): Promise<Page> {
  const { pages } = await prepare((report) => {
    const sheet = new Sheet(LINE.w, LINE.h, report);
    drawMark(sheet, { bottom: 8 });
    return [sheet.page()];
  });
  const [page] = pages;
  if (!page) throw new Error("no-line");
  return page;
}

export const linePdf = async () =>
  pagesToPdf([await linePage()], { title: "Corex Tools", made: new Date() });
