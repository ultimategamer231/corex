"use client";

import { useSyncExternalStore } from "react";

/** Touch first means a phone or a tablet; anything else is treated as a computer. */
export function isPhone(): boolean {
  return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
}

const never = () => () => undefined;

/** The word for the device in hand: "Saved on this phone only". */
export function useDeviceWord(): "phone" | "computer" {
  return useSyncExternalStore(
    never,
    () => (isPhone() ? "phone" : "computer"),
    () => "phone",
  );
}

const WIDE = "(min-width: 1024px)";
function watchWidth(change: () => void) {
  const media = matchMedia(WIDE);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}

/** Room for the form and the page side by side. Phones do not draw what they do not show. */
export function useWide(): boolean {
  return useSyncExternalStore(
    watchWidth,
    () => matchMedia(WIDE).matches,
    () => false,
  );
}
