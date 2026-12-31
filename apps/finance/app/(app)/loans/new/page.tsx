import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoanForm } from "@/components/loans/loan-form";
import { PageHeader } from "@/components/page-head";
import { forInput } from "@/lib/amounts";
import { loadCounterparties } from "@/lib/finance";
import { loadFormBasics, loadPlaces, usualPlace } from "@/lib/money-forms";
import { requirePartPage } from "@/lib/part-page";
import { words } from "@/words";

const W = words.loans;
export const metadata: Metadata = { title: W.form };
type Props = { searchParams: Promise<{ got?: string }> };

export default async function NewLoanPage({ searchParams }: Props) {
  const { supabase, office, member } = await requirePartPage("loans");
  if (!office) redirect("/loans");
  const [{ got }, basics, places, people, open, currencies] = await Promise.all([
    searchParams,
    loadFormBasics(),
    loadPlaces(supabase, false),
    loadCounterparties(supabase),
    supabase.rpc("loans_open").then(rows),
    supabase.from("currencies").select("code").eq("used", true).order("code").limit(200).then(rows),
  ]);
  return (
    <>
      <PageHeader title={W.form} back={{ href: "/loans", label: W.title }} />
      <LoanForm
        start={{
          id: crypto.randomUUID(),
          name: "",
          lender: "",
          percent: "",
          way: "equal",
          every: "month",
          payments: "",
          first_on: "",
          each: "",
          note: "",
        }}
        people={people
          .filter((c) => c.active)
          .map(({ id: person, name }) => ({ id: person, name }))}
        {...basics}
        add={{
          places,
          usual: await usualPlace(supabase, member.userId, places),
          currencies: currencies.map((c) => c.code),
          open: open
            .filter((o) => o.minor > 0)
            .map((o) => ({
              currency: o.currency,
              amount: forInput(o.minor, o.currency, basics.country),
            })),
          got: got === "books" ? "books" : "money",
        }}
      />
    </>
  );
}
