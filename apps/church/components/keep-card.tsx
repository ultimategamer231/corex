"use client";

import { useEffect } from "react";
import { dropPages, keepPage, MY_PAGES } from "@/lib/keep-page";

const KEPT = "my-card-kept";

/** Keeps the card on this phone, so it opens at a door without internet. */
export function KeepCard({ mark }: { mark: string }) {
  useEffect(() => {
    if (process.env.NODE_ENV === "development") return;
    navigator.serviceWorker?.register("/my-sw.js", { scope: "/my" }).catch(() => undefined);
    void (async () => {
      const cache = typeof caches === "undefined" ? null : await caches.open(MY_PAGES);
      const there = await cache?.match("/my/card");
      if (there && window.localStorage.getItem(KEPT) === mark) return;
      await keepPage(MY_PAGES, "/my/card", true);
      window.localStorage.setItem(KEPT, mark);
    })().catch(() => undefined);
  }, [mark]);
  return null;
}

/** This phone opens nobody's page any more, so nothing of it stays. */
export function DropCard() {
  useEffect(() => {
    void dropPages();
  }, []);
  return null;
}
