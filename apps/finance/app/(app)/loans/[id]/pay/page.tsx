import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PayForm } from "@/components/loans/pay-form";
import { PageHeader } from "@/components/page-head";
import { getShow } from "@/lib/business";
import { loadFormBasics, loadPlaces, usualPlace } from "@/lib/money-forms";
import { MANAGER, READERS } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.loans;
export const metadata: Metadata = { title: W.pay };
type Props = { params: Promise<{ id: string }> };

/** A loan that is running is paid back with every package, so this page asks only who somebody is. */
export default async function PayLoanPage({ params }: Props) {
  const { supabase, member } = await requireRoles(READERS);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  if (!memberHas(member, MANAGER)) redirect(`/loans/${id}`);
  const [loan, step, basics, show, places] = await Promise.all([
    supabase
      .from("loan_list")
      .select("name, currency, left_minor, state, next_on, next_minor, waiting, got_on")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("loan_steps")
      .select("interest_minor, paid_interest")
      .eq("loan_id", id)
      .eq("state", "waiting")
      .order("n")
      .limit(1)
      .then(rows),
    loadFormBasics(),
    getShow(),
    loadPlaces(supabase, false),
  ]);
  if (!loan) notFound();
  if (loan.state !== "running") redirect(`/loans/${id}`);
  const currency = loan.currency ?? basics.main;
  // An account in the currency of the loan comes first.
  const same = places.filter((p) => p.currency === currency);
  const usual = await usualPlace(supabase, member.userId, same.length > 0 ? same : places);
  return (
    <>
      <PageHeader
        title={W.payTitle(loan.name ?? "")}
        description={
          loan.next_on
            ? W.payAbout(show.day(loan.next_on), show.money(loan.next_minor, currency))
            : undefined
        }
        back={{ href: `/loans/${id}`, label: loan.name ?? W.title }}
      />
      <PayForm
        id={crypto.randomUUID()}
        loan={{
          id,
          currency,
          left: loan.left_minor ?? 0,
          due: loan.next_minor ?? 0,
          interest: Math.max((step[0]?.interest_minor ?? 0) - (step[0]?.paid_interest ?? 0), 0),
          more: (loan.waiting ?? 0) > 1,
          first: loan.got_on ?? basics.today,
        }}
        places={places}
        usual={usual}
        today={basics.today}
        main={basics.main}
        country={basics.country}
      />
    </>
  );
}
