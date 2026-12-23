"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

const EVERY = 4_000;
/** An open page left on a table stops asking, and starts again when it is looked at. */
const STOP_AFTER = 15 * 60_000;

/**
 * Keeps an open guest page current: when the waiter adds a stamp, the card on the guest's
 * phone changes within seconds. Asks for a few bytes only, and only while on screen.
 */
export function LiveCard() {
  const router = useRouter();
  const known = useRef<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let since = Date.now();
    let stopped = false;
    async function ask() {
      clearTimeout(timer);
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/guest/version", { cache: "no-store" });
        const { version } = (await response.json()) as { version: string | null };
        if (response.ok) {
          if (known.current !== null && version !== known.current) router.refresh();
          known.current = version ?? "";
        }
      } catch {
        // No connection just now; the next try may work.
      }
      if (!stopped && Date.now() - since < STOP_AFTER) timer = setTimeout(() => void ask(), EVERY);
    }
    const look = () => {
      since = Date.now();
      void ask();
    };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    void ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
  }, [router]);
  return null;
}
