"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Keeps a list that several people work on up to date while it is on the screen. */
export function AutoRefresh({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      // Not in the background, not without internet, and not under an open question.
      if (document.hidden || !navigator.onLine || document.querySelector('[role="dialog"]')) return;
      router.refresh();
    };
    const timer = setInterval(refresh, seconds * 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, seconds]);
  return null;
}
