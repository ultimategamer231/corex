import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { endSpread } from "@/app/(app)/costs/actions";
import { ConfirmAction } from "@/components/action-form";
import { CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { countMonths, sourceHref, SPREAD_LOOK } from "@/lib/costs";
import { getSettings } from "@/lib/org";
import { pageFrom, pageOf } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref } from "@/lib/read-page";
import { words } from "@/words";

const W = words.costs;
export const metadata: Metadata = { title: W.title };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; done?: string }>;
};
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";

/** One cost over several months: what counted, and what is still to come (FIN-100). */
export default async function SpreadPage({ params, searchParams }: Props) {
  const { supabase, office } = await requirePartPage("spreading");
  const [{ id }, query, show, business, settings] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getBusiness(),
    getSettings(),
  ]);
  if (!isUuid(id)) notFound();
  if (office) await countMonths(supabase, todayIso(settings.timezone));
  const [spread, steps] = await Promise.all([
    supabase
      .from("cost_spreads")
      .select("*, chart_accounts(name), counterparties(name)")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("cost_spread_steps")
      .select("id, n, month, amount_minor, state, journal_entries(entry_no)")
      .eq("spread_id", id)
      .order("n")
      .limit(120)
      .then(rows),
  ]);
  if (!spread) notFound();
  const main = business.main_currency;
  const page = pageFrom(query.page);
  const sum = (state: string) =>
    steps.filter((s) => s.state === state).reduce((t, s) => t + s.amount_minor, 0);
  const facts: [string, string | null | undefined][] = [
    [W.amount, show.money(spread.amount_minor, main)],
    [W.category, spread.chart_accounts.name],
    [words.kept.supplier, spread.counterparties?.name],
    [W.from, show.month(spread.first_month)],
    [W.months, show.count(spread.months)],
  ];
  return (
    <>
      <PageHeader
        title={spread.name}
        back={{ href: "/costs", label: W.title }}
        sign={
          <State look={SPREAD_LOOK[spread.state] ?? "quiet"}>
            {W.states[spread.state as keyof typeof W.states]}
          </State>
        }
      />
      {query.done === "spread" ? (
        <Alert tone="success" className="mb-5">
          {W.done}
        </Alert>
      ) : null}
      {spread.reason ? (
        <Alert tone="info" className="mb-5">
          {W.because(show.day(spread.ended_on ?? ""), spread.reason)}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <TableScroll
          label={W.steps}
          head={<CardHead id="steps" title={W.steps} />}
          foot={
            <Pages
              label={W.steps}
              page={page}
              total={steps.length}
              hrefFor={pageHref(`/costs/${id}`, {})}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.month}</Th>
                <Th>{W.state}</Th>
                <Th numeric>{W.part}</Th>
              </tr>
            </thead>
            <tbody>
              {pageOf(steps, page).map((s) => (
                <tr key={s.id}>
                  <Td>{show.month(s.month)}</Td>
                  <Td className="py-1">
                    {s.journal_entries ? (
                      <Link className={link} href={`/journal/${s.journal_entries.entry_no}`}>
                        {W.stepStates.booked}
                      </Link>
                    ) : (
                      <span className="inline-flex min-h-11 items-center text-muted">
                        {W.stepStates[s.state as keyof typeof W.stepStates]}
                      </span>
                    )}
                  </Td>
                  <Td numeric>{show.amount(s.amount_minor, main)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
        <div className="flex min-w-0 flex-col gap-5">
          <SideCard title={W.left}>
            <p className="font-display text-[28px] leading-tight font-bold tabular-nums">
              {show.money(sum("waiting"), main)}
            </p>
            <dl className="mt-3 grid gap-y-2.5 border-t border-border pt-3">
              {facts.map(([label, value]) =>
                value ? (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="text-muted">{label}</dt>
                    <dd className="text-right">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            <Link
              className={`${link} mt-2`}
              href={sourceHref(spread.source_kind, spread.source_id)}
            >
              {spread.source_kind === "bill" ? W.fromBill : W.fromMoney}
            </Link>
          </SideCard>
          {office && (spread.state === "running" || spread.state === "done") ? (
            <SideCard title={words.menu.more}>
              <div className="flex flex-wrap gap-2.5">
                {spread.state === "running" ? (
                  <ConfirmAction
                    action={endSpread}
                    fields={{ id, undo: "no" }}
                    triggerLabel={W.end}
                    triggerVariant="secondary"
                    title={W.endAsk}
                    description={W.endAbout}
                    confirmLabel={W.end}
                    reasonLabel={W.reason}
                    variant="primary"
                  />
                ) : null}
                <ConfirmAction
                  action={endSpread}
                  fields={{ id, undo: "yes" }}
                  triggerLabel={W.undo}
                  triggerVariant="secondary"
                  title={W.undoAsk}
                  description={W.undoAbout}
                  confirmLabel={W.undo}
                  reasonLabel={W.reason}
                />
              </div>
            </SideCard>
          ) : null}
        </div>
      </div>
    </>
  );
}
