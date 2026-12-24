import type { Metadata } from "next";
import { Events } from "@/components/events";

export const metadata: Metadata = { title: "Events" };

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; month?: string }>;
}) {
  return <Events {...await searchParams} />;
}
