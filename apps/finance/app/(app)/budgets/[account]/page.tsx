import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BudgetChoices } from "@/components/budgets/choices";
import { YearForm } from "@/components/budgets/year-form";
import { PageHeader } from "@/components/page-head";
import { PartNote } from "@/components/part-note";
import { forInput } from "@/lib/amounts";
import { budgetView, budgetYears } from "@/lib/budgets";
import { getBusiness, getShow } from "@/lib/business";
import { loadCategories } from "@/lib/finance";
import { getSettings } from "@/lib/org";
import { requirePartPage } from "@/lib/part-page";
import { rows } from "@corex/product/queries";
import { words } from "@/words";

const W = words.budgets;
export const metadata: Metadata = { title: W.title };
type Props = {
  params: Promise<{ account: string }>;
  searchParams: Promise<{ year?: string; basis?: string }>;
};

/** One category through a business year: the plan, and what happened (FIN-101). */
export default async function BudgetPage({ params, searchParams }: Props) {
  const { supabase, office, only } = await requirePartPage("budgets");
  const [{ account }, query, business, settings, show, categories] = await Promise.all([
    params,
    searchParams,
    getBusiness(),
    getSettings(),
    getShow(),
    loadCategories(supabase),
  ]);
  const category = isUuid(account) ? categories.find((c) => c.id === account) : undefined;
  if (!category) notFound();
  const { country, main_currency: main, year_first_month: firstMonth } = business;
  const today = todayIso(settings.timezone);
  const years = await budgetYears(supabase, {
    today,
    firstMonth,
    booksStart: business.books_start,
  });
  const view = budgetView({ ...query, show: "year" }, years, {
    today,
    firstMonth,
    basis: business.report_basis,
  });
  const months = await supabase
    .rpc("budget_months", { p_account_id: account, p_from: view.year, p_basis: view.basis })
    .order("month")
    .then(rows);
  return (
    <>
      <PageHeader
        title={W.one(category.name)}
        description={W.oneAbout}
        back={{ href: `/budgets?year=${view.year.slice(0, 7)}`, label: W.title }}
      />
      {only ? <PartNote part="budgets" /> : null}
      <BudgetChoices view={view} years={years} running={false} />
      <div className="max-w-3xl">
        <YearForm
          key={`${account}-${view.year}`}
          account={account}
          currency={main}
          country={country}
          change={office}
          realSum={show.amount(
            months.reduce((sum, m) => sum + m.actual, 0),
            main,
          )}
          months={months.map((m) => ({
            month: m.month,
            name: show.month(m.month),
            short: `${show.shortMonth(m.month)} ${m.month.slice(0, 4)}`,
            planned: m.planned > 0 ? forInput(m.planned, main, country) : "",
            real: m.month <= today || m.actual !== 0 ? show.amount(m.actual, main) : null,
          }))}
        />
      </div>
    </>
  );
}
