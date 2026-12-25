import type { Metadata } from "next";
import { StopNews } from "@/components/account/stop-news";

export const metadata: Metadata = {
  title: "Stop the news",
  robots: { index: false },
  referrer: "no-referrer",
};

export default function StopPage() {
  return <StopNews />;
}
