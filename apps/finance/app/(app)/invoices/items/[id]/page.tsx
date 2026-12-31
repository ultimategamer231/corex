import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { ItemForm } from "@/components/selling/item-form";
import { forInput } from "@/lib/amounts";
import { plainNumber } from "@/lib/form-starts";
import { partState } from "@/lib/parts";
import { MANAGER } from "@/lib/roles";
import { loadSaleBasics } from "@/lib/sale-form";
import { loadItems } from "@/lib/selling";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.selling;
export const metadata: Metadata = { title: W.items.edit };

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  const item = (await loadItems(supabase)).find((i) => i.id === id);
  if (!item) notFound();
  const [{ form }, stock] = await Promise.all([
    loadSaleBasics(supabase, { currency: item.currency }),
    partState("stock"),
  ]);
  return (
    <>
      <PageHeader title={item.name} back={{ href: "/invoices/items", label: W.tab.items }} />
      <ItemForm
        {...form}
        id={id}
        item={item}
        price={forInput(Number(item.price_minor), item.currency, form.country)}
        stock={stock === "on" || item.tracked}
        low={item.low_at === null ? "" : plainNumber(item.low_at, form.country)}
      />
    </>
  );
}
