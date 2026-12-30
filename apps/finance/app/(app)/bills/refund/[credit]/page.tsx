import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { RefundForm } from "@/components/selling/refund-form";
import { forInput } from "@/lib/amounts";
import { getShow } from "@/lib/business";
import { loadFormBasics, loadPlaces } from "@/lib/money-forms";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.buying.refund;
export const metadata: Metadata = { title: W.title };

export default async function MoneyBackPage({ params }: { params: Promise<{ credit: string }> }) {
  const { supabase } = await requireRoles(MANAGER);
  const { credit: id } = await params;
  if (!isUuid(id)) notFound();
  const [credit, places, basics, show] = await Promise.all([
    supabase
      .from("supplier_credits")
      .select("contact_id, currency, amount_minor, used_minor, status, counterparties(name)")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    loadPlaces(supabase, false),
    loadFormBasics(),
    getShow(),
  ]);
  if (credit?.status !== "posted") notFound();
  const left = credit.amount_minor - credit.used_minor;
  if (left <= 0) notFound();
  const name = credit.counterparties?.name ?? "";
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about(name, show.money(left, credit.currency))}
        back={{ href: `/counterparties/${credit.contact_id}`, label: name }}
      />
      <RefundForm
        side="supplier"
        id={crypto.randomUUID()}
        credit={id}
        currency={credit.currency}
        amount={forInput(left, credit.currency, basics.country)}
        places={places.filter((p) => p.currency === credit.currency)}
        main={basics.main}
        today={basics.today}
      />
    </>
  );
}
