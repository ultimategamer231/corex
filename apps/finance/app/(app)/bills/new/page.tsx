import type { Metadata } from "next";
import { BillForm } from "@/components/buying/bill-form";
import { PageHeader } from "@/components/page-head";
import { loadBillBasics } from "@/lib/bill-form";
import { newBill } from "@/lib/form-starts";
import { getShow } from "@/lib/business";
import { requireBuying } from "@/lib/buying";
import { MANAGER } from "@/lib/roles";
import { memberHas } from "@/lib/session";
import { words } from "@/words";

const W = words.buying;
export const metadata: Metadata = { title: W.form.add };
type Props = { searchParams: Promise<{ supplier?: string }> };

export default async function NewBillPage({ searchParams }: Props) {
  const { supabase, member } = await requireBuying();
  const [{ supplier }, basics] = await Promise.all([
    searchParams,
    loadBillBasics(supabase, { office: memberHas(member, MANAGER), show: await getShow() }),
  ]);
  return (
    <>
      <PageHeader title={W.form.add} back={{ href: "/bills", label: W.backTo }} />
      <BillForm {...basics.form} id={crypto.randomUUID()} start={newBill(basics, supplier)} />
    </>
  );
}
