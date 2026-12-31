import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { fillBudget, planCategory } from "@/app/(app)/budgets/actions";
import { FormField } from "@/components/action-form";
import { BudgetChoices } from "@/components/budgets/choices";
import { Card, CardHead } from "@/components/card";
import { options } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { NothingYet } from "@/components/selling/list";
import { DialogForm } from "@/components/settings/dialog-form";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { buttonVariants } from "@corex/ui/components/button";
import { loadBudget } from "@/lib/budget-data";
import { type BudgetRow, budgetState } from "@/lib/budgets";
import { getShow } from "@/lib/business";
import { pageFrom, pageOf } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref } from "@/lib/read-page";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.budgets;
export const metadata: Metadata = { title: W.title };
type Props = {
  searchParams: Promise<{
    year?: string;
    show?: string;
    basis?: string;
    page?: string;
    income?: string;
  }>;
};
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

/** Planned beside real, for each category (FIN-101). */
export default async function BudgetsPage({ searchParams }: Props) {
  const { supabase, office, only } = await requirePartPage("budgets");
  const [query, show] = await Promise.all([searchParams, getShow()]);
  const { view, years, list, main, running, planned, categories } = await loadBudget(
    supabase,
    query,
  );
  const year = view.year.slice(0, 7);
  const choices = { year, show: view.show, basis: view.basis };
  const of = (type: BudgetRow["type"]) => list.filter((r) => r.type === type);
  const sum = (rows: BudgetRow[], key: "planned" | "actual") =>
    rows.reduce((s, r) => s + r[key], 0);
  const result = (key: "planned" | "actual") => sum(of("income"), key) - sum(of("cost"), key);
  const add = (
    <>
      <DialogForm
        action={fillBudget}
        button={W.fill}
        look={planned ? "secondary" : "accent"}
        title={W.fill}
        about={W.fillAbout}
        save={W.fillSave}
      >
        <input type="hidden" name="year" value={view.year} />
        <FormField name="percent" label={W.fillPercent} hint={W.fillHint}>
          <Input inputMode="text" maxLength={8} autoComplete="off" defaultValue="0" />
        </FormField>
      </DialogForm>
      <DialogForm action={planCategory} button={W.add} title={W.add} save={W.next}>
        <input type="hidden" name="year" value={view.year} />
        <FormField name="account" label={W.addWhich} required>
          <Select>
            {options(
              categories
                .filter((c) => c.active)
                .map((c) => ({
                  id: c.id,
                  name: c.name,
                  group: c.type === "income" ? W.income : W.costs,
                })),
            )}
          </Select>
        </FormField>
      </DialogForm>
    </>
  );
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        actions={
          <>
            {list.length > 0 ? (
              <a
                href={`/budgets/export?${new URLSearchParams(choices).toString()}`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.excel}
              </a>
            ) : null}
            {office && planned ? add : null}
          </>
        }
      />
      {only ? <PartNote part="budgets" /> : null}
      <BudgetChoices view={view} years={years} running={running} />
      {planned ? null : (
        <NothingYet title={W.none} about={W.noneAbout}>
          {office ? add : null}
        </NothingYet>
      )}
      {list.length > 0 ? (
        <div className={cn("flex flex-col gap-5", !planned && "mt-5")}>
          {planned ? (
            <Card aria-labelledby="result">
              <CardHead id="result" title={W.result} />
              <dl className="grid grid-cols-2 gap-4 px-4 pb-5 sm:px-6">
                {(["planned", "actual"] as const).map((key) => (
                  <div key={key}>
                    <dt className="text-muted">{key === "planned" ? W.planned : W.real}</dt>
                    <dd className="font-display text-[22px] leading-tight font-bold tabular-nums sm:text-[28px]">
                      {show.money(result(key), main)}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          ) : null}
          {(["income", "cost"] as const).map((type) => {
            const rows = of(type);
            const title = type === "income" ? W.income : W.costs;
            const name = type === "income" ? "income" : "page";
            const page = pageFrom(query[name]);
            return rows.length === 0 ? null : (
              <TableScroll
                key={type}
                label={title}
                head={<CardHead id={type} title={title} />}
                foot={
                  <Pages
                    label={title}
                    page={page}
                    total={rows.length}
                    hrefFor={pageHref("/budgets", choices, { name })}
                  />
                }
              >
                <Table>
                  <thead>
                    <tr>
                      <Th>{W.category}</Th>
                      <Th numeric className="@max-lg:hidden">
                        {W.planned}
                      </Th>
                      <Th numeric>{W.real}</Th>
                      <Th numeric className="@max-lg:hidden">
                        {W.difference}
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageOf(rows, page).map((r) => (
                      <tr key={r.id}>
                        <Td className="py-1">
                          <Link className={link} href={`/budgets/${r.id}?year=${year}`}>
                            {r.name}
                          </Link>
                          <span className="block pb-2 @lg:hidden">
                            <Difference row={r} main={main} show={show} />
                          </span>
                        </Td>
                        <Td numeric className="@max-lg:hidden">
                          {show.amount(r.planned, main)}
                        </Td>
                        <Td numeric className="font-semibold">
                          {show.amount(r.actual, main)}
                          <Meter row={r} />
                        </Td>
                        <Td numeric className="@max-lg:hidden">
                          <Difference row={r} main={main} show={show} />
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <Td>{words.kept.total}</Td>
                      <Td numeric className="@max-lg:hidden">
                        {show.money(sum(rows, "planned"), main)}
                      </Td>
                      <Td numeric>{show.money(sum(rows, "actual"), main)}</Td>
                      <Td className="@max-lg:hidden" />
                    </tr>
                  </tfoot>
                </Table>
              </TableScroll>
            );
          })}
        </div>
      ) : null}
    </>
  );
}

function Difference({ row, main, show }: { row: BudgetRow; main: string; show: Show }) {
  const { kind, amount } = budgetState(row);
  if (kind === "noPlan" || kind === "onPlan") return <span className="text-muted">{W[kind]}</span>;
  return (
    <span className={kind === "over" || kind === "short" ? "text-danger" : undefined}>
      {W[kind](show.money(amount, main))}
    </span>
  );
}

/** How much of the plan is used; the words beside it say the same. */
function Meter({ row }: { row: BudgetRow }) {
  if (row.planned === 0) return null;
  const part = Math.min(100, Math.max(0, (row.actual / row.planned) * 100));
  const bad = row.type === "cost" && row.actual > row.planned;
  return (
    <span
      aria-hidden="true"
      className="mt-1.5 ml-auto block h-1.5 w-20 overflow-hidden rounded-full bg-surface"
    >
      <span
        className={cn("block h-full rounded-full", bad ? "bg-danger" : "bg-data-1")}
        style={{ width: `${part}%` }}
      />
    </span>
  );
}
