import { randomUUID } from "node:crypto";
import { isUuid } from "@corex/product/ids";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { VersionNote } from "@/components/attention/versions";
import { PageHeader } from "@/components/page-head";
import { SaleForm } from "@/components/selling/sale-form";
import { getShow } from "@/lib/business";
import { loadDraft } from "@/lib/sale-form";
import { requireSelling } from "@/lib/selling";
import { loadVersions } from "@/lib/versions";
import { words } from "@/words";

const W = words.selling;
export const metadata: Metadata = { title: W.form.editQuote };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string; version?: string }>;
};

export default async function EditPage({ params, searchParams }: Props) {
  const { supabase } = await requireSelling();
  const [{ id }, { done, version }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const draft = await loadDraft(supabase, "quote", id);
  if (!draft) redirect(`/invoices/quotes/${id}`);
  const other = version
    ? (await loadVersions(supabase, id, await getShow())).find((v) => v.id === version)
    : undefined;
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
      {other ? <VersionNote name={other.name} /> : null}
      <SaleForm
        key={other?.id}
        {...draft.form}
        kind="quote"
        id={id}
        start={{ ...draft.start, ...other?.typed }}
        version={{ next: randomUUID(), uses: other?.id }}
        editing
      />
    </>
  );
}
