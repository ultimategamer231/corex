"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

const EVENT = "corex-tools-step";

/** The last step in the address. "Skip to main content" writes "#main", which is none. */
let last = "";

function subscribe(change: () => void) {
  window.addEventListener("popstate", change);
  window.addEventListener("hashchange", change);
  window.addEventListener(EVENT, change);
  return () => {
    window.removeEventListener("popstate", change);
    window.removeEventListener("hashchange", change);
    window.removeEventListener(EVENT, change);
  };
}

/**
 * The step of a tool, such as "make" or "ready". It stands behind "#" in the address, so
 * the phone's own Back button goes one step back. Only the name of the step stands there.
 */
export function useStep<Step extends string>(
  steps: readonly [Step, ...Step[]],
): [Step, (next: Step, replace?: boolean) => void] {
  const first = steps[0];
  const hash = useSyncExternalStore(
    subscribe,
    () => {
      const now = window.location.hash.slice(1);
      if (now === "" || steps.some((name) => name === now)) last = now;
      return last;
    },
    () => "",
  );
  const step = steps.find((name) => name === hash) ?? first;

  const before = useRef(step);
  useEffect(() => {
    if (before.current === step) return;
    before.current = step;
    window.scrollTo({ top: 0, behavior: "instant" });
    document.getElementById("title")?.focus({ preventScroll: true });
  }, [step]);

  const go = useCallback(
    /** With `replace` the Back button does not lead to the step that is left. */
    (next: Step, replace = false) => {
      const { pathname, hash: now } = window.location;
      if (now.slice(1) === (next === first ? "" : next)) return;
      const address = next === first ? pathname : `#${next}`;
      if (replace) window.history.replaceState(null, "", address);
      else window.history.pushState(null, "", address);
      window.dispatchEvent(new Event(EVENT));
    },
    [first],
  );
  return [step, go];
}

/** Whether a tool is at its first step, for what stands around the tool. */
export function useAtStart(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => {
      const now = window.location.hash;
      return now === "" || (now === "#main" && last === "");
    },
    () => true,
  );
}
