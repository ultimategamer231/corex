import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Events } from "@/components/events";

export const metadata: Metadata = { title: "Event" };

/** One event: beside the list on a computer, on its own on a phone. */
export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ answer?: string; page?: string }>;
}) {
  const [{ id }, { answer, page }] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  return <Events open={id} answer={answer} page={page} />;
}
