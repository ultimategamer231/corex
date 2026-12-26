"use client";

import { useDeferredValue, useMemo } from "react";
import type { Draw } from "../draw/drawing";
import type { SavedPicture } from "../draw/open-picture";
import { usePicture } from "../use-picture";
import type { Paper } from "./draft";
import { paperDraw } from "./looks";

/**
 * The drawing of a paper. It depends on the words themselves, not on the object around them:
 * a paper that comes back from the list the same must not be drawn and made again.
 */
export function usePaperDraw(paper: Paper, logo: SavedPicture | null, line: boolean) {
  // The boxes answer at once; the page follows a moment later.
  const typed = useDeferredValue(
    JSON.stringify([paper.kind, paper.business, paper.style, paper.content]),
  );
  const shown = useMemo<Paper>(() => {
    const [kind, business, style, content] = JSON.parse(typed) as unknown[];
    return { id: "", saved: 0, kind, business, style, content } as Paper;
  }, [typed]);
  const picture = usePicture(logo);
  const draw = useMemo<Draw | null>(
    // Undefined: the logo is still being opened, and a page without it would blink.
    () => (picture === undefined ? null : paperDraw(shown, picture, line)),
    [shown, picture, line],
  );
  return { shown, picture, draw };
}
