import type { Metadata } from "next";
import { PageHeader } from "@/components/page-head";
import { ItemForm } from "@/components/selling/item-form";
import { MANAGER } from "@/lib/roles";
import { loadSaleBasics } from "@/lib/sale-form";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.selling;
export const metadata: Metadata = { title: W.items.add };

export default async function NewItemPage() {
  const { supabase } = await requireRoles(MANAGER);
  const { form } = await loadSaleBasics(supabase, {});
  return (
    <>
      <PageHeader title={W.items.add} back={{ href: "/invoices/items", label: W.tab.items }} />
      <ItemForm {...form} id={crypto.randomUUID()} price="" />
    </>
  );
}
