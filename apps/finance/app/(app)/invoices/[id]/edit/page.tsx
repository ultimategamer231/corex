import { isUuid } from "@corex/product/ids";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { SaleForm } from "@/components/selling/sale-form";
import { loadDraft } from "@/lib/sale-form";
import { requireSelling } from "@/lib/selling";
import { words } from "@/words";

const W = words.selling;
export const metadata: Metadata = { title: W.form.editInvoice };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
};

export default async function EditPage({ params, searchParams }: Props) {
  const { supabase } = await requireSelling();
  const [{ id }, { done }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const draft = await loadDraft(supabase, "invoice", id);
  if (!draft) redirect(`/invoices/${id}`);
  return (
    <>
      <PageHeader title={W.form.editInvoice} back={{ href: "/invoices", label: W.backTo }} />
      {done === "invoiced" ? (
        <Alert tone="success" className="mb-5">
          {W.done.invoiced}
        </Alert>
      ) : null}
      <SaleForm {...draft.form} kind="invoice" id={id} start={draft.start} editing />
    </>
  );
}
