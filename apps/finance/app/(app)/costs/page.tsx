import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { countEarly } from "@/app/(app)/costs/actions";
import { FormField } from "@/components/action-form";
import { CardHead } from "@/components/card";
import { AmountField } from "@/components/money/plain-amount";
import { options } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { countMonths, SPREAD_LOOK } from "@/lib/costs";
import { loadCategories } from "@/lib/finance";
import type { BookedLine } from "@/lib/hand-entry";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref, readPage } from "@/lib/read-page";
import { words } from "@/words";

const W = words.costs;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ page?: string; early?: string }> };
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

/** Costs over several months, and costs that count before their bill comes (FIN-100). */
export default async function CostsPage({ searchParams }: Props) {
  const { supabase, office, only } = await requirePartPage("spreading");
  const [params, show, business, settings, categories] = await Promise.all([
    searchParams,
    getShow(),
    getBusiness(),
    getSettings(),
    loadCategories(supabase),
  ]);
  const today = todayIso(settings.timezone);
  if (office) await countMonths(supabase, today);
  const main = business.main_currency;
  const waiting = await supabase
    .from("chart_accounts")
    .select("id")
    .eq("key", "estimated_costs")
    .single()
    .then(rows);
  const [spreads, early] = await Promise.all([
    readPage(pageFrom(params.page), (from, to) =>
      supabase
        .from("cost_spreads")
        .select(
          "id, name, amount_minor, first_month, months, state, chart_accounts(name), cost_spread_steps(amount_minor, state)",
          { count: "exact" },
        )
        .order("state", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    readPage(pageFrom(params.early), (from, to) =>
      supabase
        .from("hand_entries")
        .select("id, entry_date, memo, lines, back_on, state", { count: "exact" })
        .contains("lines", JSON.stringify([{ account: waiting.id }]))
        .not("back_on", "is", null)
        .order("entry_date", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
  const costs = categories.filter((c) => c.type === "cost" && c.active);
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        actions={
          office ? (
            <DialogForm
              action={countEarly}
              button={W.earlyAdd}
              title={W.earlyAdd}
              about={W.earlyAbout}
              save={W.earlySave}
            >
              <input type="hidden" name="id" value={crypto.randomUUID()} />
              <FormField name="name" label={W.earlyName} required>
                <Input maxLength={160} autoComplete="off" />
              </FormField>
              <AmountField name="amount" label={W.earlyAmount(main)} />
              <FormField name="category" label={W.earlyCategory} required>
                <Select defaultValue="">
                  <option value="" disabled>
                    {W.errors.category}
                  </option>
                  {options(costs)}
                </Select>
              </FormField>
              <FormField name="date" label={W.earlyDate} hint={W.earlyDateHint} required>
                <Input type="date" defaultValue={today} max={today} />
              </FormField>
            </DialogForm>
          ) : null
        }
      />
      {only ? <PartNote part="spreading" /> : null}
      <div className="flex flex-col gap-5">
        <TableScroll
          label={W.spreads}
          head={<CardHead id="spreads" title={W.spreads} line={spreads.list.length === 0} />}
          foot={
            <Pages
              label={W.spreads}
              page={spreads.page}
              total={spreads.total}
              hrefFor={pageHref("/costs", { early: params.early })}
            />
          }
        >
          {spreads.list.length === 0 ? (
            <div className="px-4 py-6 sm:px-6">
              <p className="font-semibold">{W.none}</p>
              <p className="mt-1 max-w-xl text-muted">{W.noneAbout}</p>
              <Link href="/bills" className={`${buttonVariants({ variant: "secondary" })} mt-4`}>
                {W.openBills}
              </Link>
            </div>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{W.cost}</Th>
                  <Th className="@max-3xl:hidden">{W.category}</Th>
                  <Th className="@max-2xl:hidden">{W.from}</Th>
                  <Th className="@max-xl:hidden">{W.months}</Th>
                  <Th className="@max-lg:hidden">{W.state}</Th>
                  <Th numeric className="@max-2xl:hidden">
                    {W.amount}
                  </Th>
                  <Th numeric>{W.left}</Th>
                </tr>
              </thead>
              <tbody>
                {spreads.list.map((s) => {
                  const steps = s.cost_spread_steps;
                  const open = steps.filter((x) => x.state === "waiting");
                  const counted = steps.filter((x) => x.state === "booked").length;
                  const months = W.monthsOf(show.count(counted), show.count(s.months));
                  const sign = (
                    <State look={SPREAD_LOOK[s.state] ?? "quiet"}>
                      {W.states[s.state as keyof typeof W.states]}
                    </State>
                  );
                  return (
                    <tr key={s.id}>
                      <Td className="py-1">
                        <Link className={link} href={`/costs/${s.id}`}>
                          {s.name}
                        </Link>
                        <span className="block pb-2 text-sm text-muted @xl:hidden">
                          {`${W.months}: ${months}`}
                        </span>
                      </Td>
                      <Td className="@max-3xl:hidden">{s.chart_accounts.name}</Td>
                      <Td className="whitespace-nowrap @max-2xl:hidden">
                        {show.month(s.first_month)}
                      </Td>
                      <Td className="@max-xl:hidden">{months}</Td>
                      <Td className="@max-lg:hidden">{sign}</Td>
                      <Td numeric className="@max-2xl:hidden">
                        {show.amount(s.amount_minor, main)}
                      </Td>
                      <Td numeric className="font-semibold">
                        {show.money(
                          open.reduce((sum, x) => sum + x.amount_minor, 0),
                          main,
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </TableScroll>
        <TableScroll
          label={W.earlyList}
          head={<CardHead id="early" title={W.earlyList} line={early.list.length === 0} />}
          foot={
            <Pages
              label={W.earlyList}
              page={early.page}
              total={early.total}
              hrefFor={pageHref("/costs", { page: params.page }, { name: "early" })}
            />
          }
        >
          {early.list.length === 0 ? (
            <p className="px-4 py-5 text-muted sm:px-6">{W.earlyNone}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{W.cost}</Th>
                  <Th className="@max-md:hidden">{W.earlyDate}</Th>
                  <Th className="@max-xl:hidden">{W.state}</Th>
                  <Th numeric>{W.amount}</Th>
                </tr>
              </thead>
              <tbody>
                {early.list.map((e) => {
                  const back = e.back_on ?? "";
                  const state =
                    e.state === "cancelled"
                      ? W.states.undone
                      : (back <= today ? W.earlyWasBack : W.earlyBack)(show.day(back));
                  return (
                    <tr key={e.id}>
                      <Td className="py-1">
                        <Link className={link} href={`/journal/by-hand/${e.id}`}>
                          {e.memo}
                        </Link>
                        <span className="block pb-2 text-sm text-muted @xl:hidden">{state}</span>
                      </Td>
                      <Td className="whitespace-nowrap @max-md:hidden">{show.day(e.entry_date)}</Td>
                      <Td className="@max-xl:hidden">{state}</Td>
                      <Td numeric className="font-semibold">
                        {show.money(
                          (e.lines as BookedLine[]).reduce((sum, l) => sum + (l.debit ?? 0), 0),
                          main,
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </TableScroll>
      </div>
    </>
  );
}
