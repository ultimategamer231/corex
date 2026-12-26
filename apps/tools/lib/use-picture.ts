"use client";

import { useEffect, useState } from "react";
import { type SavedPicture, toPicture } from "./draw/open-picture";
import type { Picture } from "./draw/page";

/** A saved picture, opened for drawing. `null` when there is none, `undefined` while opening. */
export function usePicture(saved: SavedPicture | null): Picture | null | undefined {
  const [open, setOpen] = useState<{ of: string; picture: Picture | null }>();
  const data = saved?.data;
  useEffect(() => {
    if (!saved) return;
    let old = false;
    toPicture(saved).then(
      (picture) => {
        if (!old) setOpen({ of: saved.data, picture });
      },
      // A picture that no longer opens is left out; the rest of the work stays.
      () => {
        if (!old) setOpen({ of: saved.data, picture: null });
      },
    );
    return () => {
      old = true;
    };
    // The data says everything; the object around it is new at every change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  if (!saved) return null;
  return open?.of === saved.data ? open.picture : undefined;
}
