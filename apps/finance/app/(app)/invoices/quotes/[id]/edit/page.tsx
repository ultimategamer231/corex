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
export const metadata: Metadata = { title: W.form.editQuote };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
};

export default async function EditPage({ params, searchParams }: Props) {
  const { supabase } = await requireSelling();
  const [{ id }, { done }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const draft = await loadDraft(supabase, "quote", id);
  if (!draft) redirect(`/invoices/quotes/${id}`);
  return (
    <>
      <PageHeader
        title={W.form.editQuote}
        back={{ href: "/invoices/quotes", label: W.backToQuotes }}
      />
      {done === "invoiced" ? (
        <Alert tone="success" className="mb-5">
          {W.done.invoiced}
        </Alert>
      ) : null}
      <SaleForm {...draft.form} kind="quote" id={id} start={draft.start} editing />
    </>
  );
}
