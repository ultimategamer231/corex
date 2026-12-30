import type { Metadata } from "next";
import { OfflineRoot } from "@/components/books/offline-root";
import { words } from "@/words";

export const metadata: Metadata = { title: words.offlinePage.title };

/** Shown by the service worker for pages not opened while online (SPEC.md 10.2). */
export default function OfflinePage() {
  return <OfflineRoot />;
}
