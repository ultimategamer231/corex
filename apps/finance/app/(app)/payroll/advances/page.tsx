import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { GiveLoan } from "@/components/payroll/loan-forms";
import { LoanTable } from "@/components/payroll/loan-table";
import { PayrollTabs } from "@/components/payroll/tabs";
import { NothingYet } from "@/components/selling/list";
import { getShow } from "@/lib/business";
import { loadFormBasics, loadPlaces } from "@/lib/money-forms";
import { pageFrom } from "@/lib/pages";
import { requirePayroll } from "@/lib/payroll-access";
import { pageHref, readPage } from "@/lib/read-page";
import { words } from "@/words";

const W = words.payroll;
export const metadata: Metadata = { title: W.advances };
type Props = { searchParams: Promise<{ page?: string }> };

/** Money staff got early, and what of it came back (FIN-51). */
export default async function AdvancesPage({ searchParams }: Props) {
  const access = await requirePayroll({ single: true });
  const { supabase, change, only } = access;
  const [show, params, basics] = await Promise.all([getShow(), searchParams, loadFormBasics()]);
  const [loans, places, people] = await Promise.all([
    readPage(pageFrom(params.page), (from, to) =>
      supabase
        .from("staff_loans")
        .select(
          "id, kind, given_on, currency, amount_minor, back_minor, monthly_minor, status, employees(first_name, last_name)",
          { count: "exact" },
        )
        .order("status", { ascending: false })
        .order("given_on", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    change ? loadPlaces(supabase, false) : [],
    change
      ? supabase
          .from("employees")
          .select("id, first_name, last_name, currency")
          .eq("status", "active")
          .order("first_name")
          .order("last_name")
          .order("id")
          .limit(1000)
          .then(rows)
      : [],
  ]);
  const give = change ? (
    <GiveLoan
      look="accent"
      people={people.map((p) => ({
        id: p.id,
        name: `${p.first_name} ${p.last_name}`,
        currency: p.currency,
      }))}
      places={places}
      main={basics.main}
      today={basics.today}
    />
  ) : null;
  return (
    <>
      <PageHeader
        title={W.advances}
        description={W.advancesAbout}
        actions={loans.total > 0 ? give : null}
      />
      <PayrollTabs here="/payroll/advances" access={access} />
      {only ? <PartNote part="payroll" /> : null}
      {loans.total === 0 ? (
        <NothingYet title={W.noAdvances} about={W.noAdvancesAbout}>
          {give}
        </NothingYet>
      ) : (
        <LoanTable
          label={W.advances}
          loans={loans.list.map((l) => ({
            ...l,
            name: `${l.employees.first_name} ${l.employees.last_name}`,
          }))}
          show={show}
          foot={
            <Pages
              label={W.advances}
              page={loans.page}
              total={loans.total}
              hrefFor={pageHref("/payroll/advances", {})}
            />
          }
        />
      )}
    </>
  );
}
