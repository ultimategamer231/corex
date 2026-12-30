import type { Metadata } from "next";
import { PageHeader } from "@/components/page-head";
import { SaleForm } from "@/components/selling/sale-form";
import { newSale } from "@/lib/form-starts";
import { loadSaleBasics } from "@/lib/sale-form";
import { requireSelling } from "@/lib/selling";
import { words } from "@/words";

const W = words.selling;
export const metadata: Metadata = { title: W.form.quote };
type Props = { searchParams: Promise<{ customer?: string }> };

export default async function NewPage({ searchParams }: Props) {
  const { supabase } = await requireSelling();
  const [{ customer }, basics] = await Promise.all([searchParams, loadSaleBasics(supabase, {})]);
  return (
    <>
      <PageHeader title={W.form.quote} back={{ href: "/invoices/quotes", label: W.backToQuotes }} />
      <SaleForm
        {...basics.form}
        kind="quote"
        id={crypto.randomUUID()}
        start={newSale(basics, customer)}
      />
    </>
  );
}
