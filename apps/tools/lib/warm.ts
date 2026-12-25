"use client";

import { useEffect, useRef } from "react";

/** Sent when the parts a tool needs later are here, so that they are kept for offline use. */
export const WARM_EVENT = "corex-tools-warm";
/** Everything loaded after this mark counts as "later" in the size tests (TOOL-02). */
export const WARM_MARK = "corex-tools-warm";

/**
 * Loads the parts of a tool that are needed only at the end (letters, the code reader)
 * once the person starts to work, so that the whole job also ends without internet.
 */
export function useWarm(started: boolean, parts: () => Promise<unknown>[]) {
  const done = useRef(false);
  const load = useRef(parts);
  useEffect(() => {
    if (!started || done.current || !navigator.onLine) return;
    done.current = true;
    performance.mark(WARM_MARK);
    void Promise.allSettled(load.current()).then(() => window.dispatchEvent(new Event(WARM_EVENT)));
  }, [started]);
}
