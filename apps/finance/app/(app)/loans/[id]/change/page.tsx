import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LoanForm } from "@/components/loans/loan-form";
import { PageHeader } from "@/components/page-head";
import { loadCounterparties } from "@/lib/finance";
import { loadFormBasics } from "@/lib/money-forms";
import { requirePartPage } from "@/lib/part-page";
import { words } from "@/words";

const W = words.loans;
export const metadata: Metadata = { title: W.change };
type Props = { params: Promise<{ id: string }> };

export default async function ChangeLoanPage({ params }: Props) {
  const { supabase, office } = await requirePartPage("loans");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  if (!office) redirect(`/loans/${id}`);
  const [loan, basics, people] = await Promise.all([
    supabase.from("loan_list").select("*").eq("id", id).maybeSingle().then(rows),
    loadFormBasics(),
    loadCounterparties(supabase),
  ]);
  if (!loan) notFound();
  if (loan.state !== "running") redirect(`/loans/${id}`);
  return (
    <>
      <PageHeader
        title={W.change}
        description={W.changeAbout}
        back={{ href: `/loans/${id}`, label: loan.name ?? W.title }}
      />
      <LoanForm
        start={{
          id,
          name: loan.name ?? "",
          lender: loan.contact_id ?? "",
          percent: String(Number(loan.percent)),
          way: loan.way ?? "equal",
          every: loan.every ?? "month",
          payments: String(loan.waiting ?? 1),
          first_on: loan.next_on ?? basics.today,
          each: "",
          note: loan.note ?? "",
        }}
        people={people
          .filter((c) => c.active || c.id === loan.contact_id)
          .map(({ id: person, name }) => ({ id: person, name }))}
        {...basics}
        change={{
          revision: loan.revision ?? 0,
          currency: loan.currency ?? basics.main,
          left: loan.left_minor ?? 0,
        }}
      />
    </>
  );
}
