"use client";

import { useSyncExternalStore } from "react";
import { today } from "./day";

/** A page can stay open for days, so the day is looked at again and again. */
function subscribe(change: () => void) {
  const timer = setInterval(change, 60_000);
  document.addEventListener("visibilitychange", change);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", change);
  };
}

/** Today on this device, as "2026-12-28"; "" before the page is ready. */
export const useToday = (): string =>
  useSyncExternalStore(
    subscribe,
    () => today(),
    () => "",
  );
