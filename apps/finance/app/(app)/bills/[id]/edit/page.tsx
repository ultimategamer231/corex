import { randomUUID } from "node:crypto";
import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { VersionNote } from "@/components/attention/versions";
import { BillForm } from "@/components/buying/bill-form";
import { PageHeader } from "@/components/page-head";
import { billValues, loadBillBasics } from "@/lib/bill-form";
import { getShow } from "@/lib/business";
import { loadBill, requireBuying } from "@/lib/buying";
import { signedFiles } from "@/lib/files";
import { MANAGER } from "@/lib/roles";
import { memberHas } from "@/lib/session";
import { loadVersions } from "@/lib/versions";
import { words } from "@/words";

const W = words.buying;
export const metadata: Metadata = { title: W.form.edit };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ version?: string }>;
};

export default async function EditBillPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireBuying();
  const [{ id }, { version }, show] = await Promise.all([params, searchParams, getShow()]);
  const bill = isUuid(id) ? await loadBill(supabase, id) : null;
  if (!bill) notFound();
  if (bill.status !== "draft") redirect(`/bills/${id}`);
  const other = version
    ? (await loadVersions(supabase, id, show)).find((v) => v.id === version)
    : undefined;
  const [basics, photos] = await Promise.all([
    loadBillBasics(supabase, {
      office: memberHas(member, MANAGER),
      show,
      keep: bill,
    }),
    signedFiles([...bill.bill_files.map((f) => f.file_id), ...(other?.typed.photos ?? [])]),
  ]);
  return (
    <>
      <PageHeader title={W.form.edit} back={{ href: `/bills/${id}`, label: W.draft }} />
      {other ? <VersionNote name={other.name} /> : null}
      <BillForm
        key={other?.id}
        {...basics.form}
        id={id}
        start={{ ...billValues(bill, basics), ...other?.typed }}
        photos={photos}
        version={{ next: randomUUID(), uses: other?.id }}
        editing
      />
    </>
  );
}
