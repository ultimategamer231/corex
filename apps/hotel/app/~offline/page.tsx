import type { Metadata } from "next";
import { OfflineRoot } from "@/components/offline/root";

export const metadata: Metadata = { title: "Without internet" };

/** The service worker shows this at any address of the hotel when there is no internet. */
export default function OfflinePage() {
  return <OfflineRoot />;
}
