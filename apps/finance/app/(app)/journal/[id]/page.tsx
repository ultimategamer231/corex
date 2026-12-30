import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EntryView } from "@/components/journal-entry";
import { getBusiness, getShow } from "@/lib/business";
import { journalEntry } from "@/lib/journal";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.books;
export const metadata: Metadata = { title: W.journal };

type Props = { params: Promise<{ id: string }> };

export default async function EntryPage({ params }: Props) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  // By its number, as reports and people name it, or by its id.
  const number = /^\d{1,12}$/.test(id) ? Number(id) : null;
  if (number === null && !isUuid(id)) notFound();
  const [entry, business, show] = await Promise.all([
    journalEntry(supabase, number ?? id),
    getBusiness(),
    getShow(),
  ]);
  if (!entry) notFound();
  return <EntryView entry={entry} currency={business.main_currency} show={show} />;
}
