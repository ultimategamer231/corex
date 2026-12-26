"use client";

import { useEffect, useRef } from "react";

/** Sent when the parts a tool needs later are here, so that they are kept for offline use. */
export const WARM_EVENT = "corex-tools-warm";
/** Everything loaded after this mark counts as "later" in the size tests (TOOL-02). */
export const WARM_MARK = "corex-tools-warm";
/** Set when all of them are here, for the tests that then take the internet away (TOOL-03). */
export const WARM_DONE = "corex-tools-warm-done";

/**
 * Loads the parts of a page that are needed only later (letters, the code reader, small
 * windows) once the page itself is ready, so that a tool opened once does its whole job
 * without internet (TOOL-03). What fails is tried again when the internet is back.
 */
export function useWarm(parts: () => Promise<unknown>[]) {
  const load = useRef(parts);
  useEffect(() => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = async () => {
      if (done || !navigator.onLine) return;
      done = true;
      performance.mark(WARM_MARK);
      const results = await Promise.allSettled(load.current());
      if (results.some(({ status }) => status === "rejected")) done = false;
      else performance.mark(WARM_DONE);
      window.dispatchEvent(new Event(WARM_EVENT));
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void start(), 600);
    };
    if (document.readyState === "complete") soon();
    else window.addEventListener("load", soon, { once: true });
    window.addEventListener("online", soon);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", soon);
      window.removeEventListener("online", soon);
    };
  }, []);
}
