"use client";

import { useDeferredValue, useMemo } from "react";
import type { Draw } from "../draw/drawing";
import { usePicture } from "../use-picture";
import type { Cv } from "./draft";
import { cvDraw } from "./looks";

/** The drawing of a CV. It depends on the words, not on the object around them or the step. */
export function useCvDraw(cv: Cv, line: boolean) {
  // The boxes answer at once; the page follows a moment later. The photo is far too long to be
  // compared at every letter, and has its own hook.
  const typed = useDeferredValue(JSON.stringify({ ...cv, photo: null, at: "details" }));
  const shown = useMemo(() => JSON.parse(typed) as Cv, [typed]);
  const picture = usePicture(cv.photoOn ? cv.photo : null);
  const draw = useMemo<Draw | null>(
    // Undefined: the photo is still being opened, and a page without it would blink.
    () => (picture === undefined ? null : cvDraw(shown, picture, line)),
    [shown, picture, line],
  );
  return { shown, picture, draw };
}
