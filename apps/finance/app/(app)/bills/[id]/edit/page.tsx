import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BillForm } from "@/components/buying/bill-form";
import { PageHeader } from "@/components/page-head";
import { billValues, loadBillBasics } from "@/lib/bill-form";
import { getShow } from "@/lib/business";
import { loadBill, requireBuying } from "@/lib/buying";
import { signedFiles } from "@/lib/files";
import { MANAGER } from "@/lib/roles";
import { memberHas } from "@/lib/session";
import { words } from "@/words";

const W = words.buying;
export const metadata: Metadata = { title: W.form.edit };

export default async function EditBillPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, member } = await requireBuying();
  const { id } = await params;
  const bill = isUuid(id) ? await loadBill(supabase, id) : null;
  if (!bill) notFound();
  if (bill.status !== "draft") redirect(`/bills/${id}`);
  const [basics, photos] = await Promise.all([
    loadBillBasics(supabase, {
      office: memberHas(member, MANAGER),
      show: await getShow(),
      keep: bill,
    }),
    signedFiles(bill.bill_files.map((f) => f.file_id)),
  ]);
  return (
    <>
      <PageHeader title={W.form.edit} back={{ href: `/bills/${id}`, label: W.draft }} />
      <BillForm {...basics.form} id={id} start={billValues(bill, basics)} photos={photos} editing />
    </>
  );
}
