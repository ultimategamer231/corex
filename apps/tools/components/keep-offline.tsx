"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { KEEP_MESSAGE, isKeptPage, isPageFile } from "@/lib/offline";
import { WARM_EVENT } from "@/lib/warm";

/** Files this page has loaded so far. */
function loadedFiles(): string[] {
  return performance
    .getEntriesByType("resource")
    .map((entry) => new URL(entry.name, location.href))
    .filter((url) => url.origin === location.origin && isPageFile(url.pathname))
    .map((url) => url.pathname + url.search);
}

/**
 * Starts the service worker and tells it which files this page needs, so that a tool that
 * was opened once also works without internet (TOOL-03).
 */
export function KeepOffline() {
  const path = usePathname();
  useEffect(() => {
    if (process.env.NODE_ENV === "development" || !("serviceWorker" in navigator)) return;
    let gone = false;
    const keep = async () => {
      try {
        await navigator.serviceWorker.register("/serwist/sw.js", { scope: "/" });
        const { active } = await navigator.serviceWorker.ready;
        if (gone) return;
        active?.postMessage({
          type: KEEP_MESSAGE,
          page: isKeptPage(path) ? path : undefined,
          files: loadedFiles(),
        });
      } catch {
        // Without a service worker the tools work as before, only not without internet.
      }
    };
    // After the page itself: the line may be slow.
    const later = () => setTimeout(() => void keep(), 500);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      timer = later();
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    const warmed = () => void keep();
    window.addEventListener(WARM_EVENT, warmed);
    return () => {
      gone = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("load", start);
      window.removeEventListener(WARM_EVENT, warmed);
    };
  }, [path]);
  return null;
}
