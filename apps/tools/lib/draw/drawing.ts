import { loadFonts } from "./fonts";
import type { Page } from "./page";
import { ToolError } from "../errors";
import { type LetterReport, letterReport } from "./text";

/** Builds the pages of a document from its data. Runs again when more letters arrive. */
export type Draw = (report: LetterReport) => Page[];

export type Drawing = {
  pages: Page[];
  /** Signs that no letter file has, such as emoji. They are left out of the document. */
  missing: string[];
};

/** Draws, loads the letters this text turned out to need, and draws again. */
export async function prepare(draw: Draw): Promise<Drawing> {
  // Each round can only ask for the next file of a chain, and a chain has three at most.
  for (let round = 0; round < 6; round++) {
    const report = letterReport();
    const pages = draw(report);
    if (report.wanted.size === 0) return { pages, missing: [...report.missing] };
    await loadFonts(report.wanted).catch(() => {
      throw new ToolError("no-letters");
    });
  }
  throw new ToolError("no-letters");
}
