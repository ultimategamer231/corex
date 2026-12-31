import { currencyInfo } from "@corex/core/money-any";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { removeExpected, saveExpected, saveForecastSettings } from "@/app/(app)/forecast/actions";
import { ConfirmAction, FormField } from "@/components/action-form";
import { Card, CARD, CardHead } from "@/components/card";
import { ForecastChart } from "@/components/forecast/chart";
import { AmountField } from "@/components/money/plain-amount";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { SideCard } from "@/components/selling/side";
import { DialogForm } from "@/components/settings/dialog-form";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { Tabs } from "@/components/tabs";
import { forInput } from "@/lib/amounts";
import { getBusiness, getShow } from "@/lib/business";
import { everyDay, type Forecast, itemHref, itemName, RANGES } from "@/lib/forecast";
import { PAGE_ROWS, pageFrom } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref, readPage } from "@/lib/read-page";
import { linesFor } from "@/lib/scale";
import { numberStyle, roughly, type Show } from "@/lib/show";
import { words } from "@/words";

const W = words.forecast;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ days?: string; page?: string; own?: string }> };
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

/** How much money there will be, and the day it runs low (FIN-58). */
export default async function ForecastPage({ searchParams }: Props) {
  const { supabase, office } = await requirePartPage("forecast");
  const [query, show, business] = await Promise.all([searchParams, getShow(), getBusiness()]);
  const days = RANGES.find((r) => String(r) === query.days) ?? 30;
  const { main_currency: main, country } = business;
  const page = pageFrom(query.page);
  const read = (skip: number) =>
    supabase.rpc("forecast_items", { p_days: days, p_skip: skip, p_limit: PAGE_ROWS }).then(rows);
  const [cash, asked, own, settings] = await Promise.all([
    supabase.rpc("cash_forecast", { p_days: days }).then(rows),
    read((page - 1) * PAGE_ROWS),
    readPage(pageFrom(query.own), (from, to) =>
      supabase
        .from("expected_items")
        .select("id, name, kind, day, amount_minor", { count: "exact" })
        .eq("active", true)
        .order("day", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    supabase.from("business").select("low_money_minor, late_days").single().then(rows),
  ]);
  const f = cash as unknown as Forecast;
  // A page that is not there any more: the first one.
  const gone = asked.length === 0 && page > 1;
  const items = gone ? await read(0) : asked;
  const all = everyDay(f);
  const { decimals } = currencyInfo(main);
  const style = numberStyle(country);
  const after = all.map((d) => d.after);
  const lines = linesFor(Math.min(...after, f.limit), Math.max(...after, f.limit));
  const range = days === 30 ? undefined : String(days);
  const facts: [string, number][] = [
    [W.now, f.start],
    [W.lowest(show.day(f.lowest.day)), f.lowest.after],
    [W.end(show.day(f.to)), f.end],
  ];
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        actions={
          office ? (
            <DialogForm action={saveForecastSettings} button={W.settings} title={W.settingsTitle}>
              <AmountField
                name="low"
                label={W.limit(main)}
                hint={W.limitHint}
                required={false}
                value={f.limit > 0 ? forInput(f.limit, main, country) : ""}
              />
              <FormField name="late" label={W.lateDays} hint={W.lateHint}>
                <Input
                  inputMode="numeric"
                  maxLength={2}
                  autoComplete="off"
                  defaultValue={settings.late_days ?? ""}
                />
              </FormField>
            </DialogForm>
          ) : null
        }
      />
      <Tabs
        label={W.range}
        here={days === 30 ? "/forecast" : `/forecast?days=${days}`}
        tabs={RANGES.map((r) => ({
          href: r === 30 ? "/forecast" : `/forecast?days=${r}`,
          label: W.days(r),
        }))}
      />
      <Answer f={f} days={days} main={main} show={show} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card aria-labelledby="chart">
            <CardHead id="chart" title={W.chart} />
            <div className="px-4 pb-5 sm:px-6">
              <ForecastChart
                lines={lines.map((at) => ({ at, text: roughly(at, decimals, style) }))}
                limit={f.limit > 0 ? f.limit : null}
                days={all.map((d) => ({
                  after: d.after,
                  long: show.day(d.day),
                  short: show.shortDay(d.day),
                  afterText: show.money(d.after, main),
                  inText: d.in > 0 ? show.money(d.in, main) : null,
                  outText: d.out > 0 ? show.money(d.out, main) : null,
                }))}
              />
            </div>
          </Card>
          <TableScroll
            label={W.table}
            head={<CardHead id="items" title={W.table} line={items.length === 0} />}
            foot={
              <Pages
                label={W.table}
                page={gone ? 1 : page}
                total={items[0]?.total ?? 0}
                hrefFor={pageHref("/forecast", { days: range, own: query.own })}
              />
            }
          >
            {items.length === 0 ? (
              <p className="px-4 py-5 text-muted sm:px-6">{W.noItems}</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th className="@max-md:hidden">{W.expected}</Th>
                    <Th>{W.what}</Th>
                    <Th numeric>{`${W.amount}, ${main}`}</Th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i, n) => {
                    const href = itemHref(i);
                    const name = itemName(i, show);
                    const late = i.due < i.day ? W.wasDue(show.day(i.due)) : null;
                    return (
                      <tr key={`${i.kind}-${i.source_id ?? i.name}-${n}`}>
                        <Td className="whitespace-nowrap @max-md:hidden">{show.day(i.day)}</Td>
                        <Td className="py-1.5">
                          {href ? (
                            <Link className={link} href={href}>
                              {name}
                            </Link>
                          ) : (
                            <span className="inline-flex min-h-11 items-center">{name}</span>
                          )}
                          <span className="-mt-1 block text-sm text-muted">
                            <span className="@md:hidden">{show.day(i.day)}. </span>
                            {[W.kinds[i.kind as keyof typeof W.kinds], late]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                        </Td>
                        <Td numeric className="font-semibold whitespace-nowrap">
                          {`${i.amount > 0 ? "+" : ""}${show.amount(i.amount, main)}`}
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </TableScroll>
          <section aria-labelledby="own" className={CARD}>
            <CardHead id="own" title={W.own}>
              {office ? <Own main={main} country={country} today={f.today} /> : null}
            </CardHead>
            <p className="px-4 pb-4 text-muted sm:px-6">
              {own.total === 0 ? `${W.ownNone} ${W.ownAbout}` : W.ownAbout}
            </p>
            {own.total === 0 ? null : (
              <>
                <ul className="divide-y divide-border border-t border-border">
                  {own.list.map((e) => (
                    <li
                      key={e.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6"
                    >
                      <span className="min-w-0">
                        <span className="block font-semibold break-words">{e.name}</span>
                        <span className="text-sm text-muted">
                          {`${show.day(e.day)}, ${e.kind === "in" ? W.kindIn : W.kindOut}`}
                          {e.day < f.today ? `. ${W.past}` : null}
                        </span>
                      </span>
                      <span className="flex flex-wrap items-center gap-2.5">
                        <span className="font-semibold tabular-nums">
                          {show.money(e.amount_minor, main)}
                        </span>
                        {office ? (
                          <>
                            <Own main={main} country={country} today={f.today} item={e} />
                            <ConfirmAction
                              action={removeExpected}
                              fields={{ id: e.id }}
                              triggerLabel={W.remove}
                              title={W.removeAsk(e.name)}
                              description={W.removeAbout}
                              confirmLabel={W.remove}
                            />
                          </>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
                <Pages
                  label={W.own}
                  page={own.page}
                  total={own.total}
                  hrefFor={pageHref(
                    "/forecast",
                    { days: range, page: query.page },
                    { name: "own" },
                  )}
                />
              </>
            )}
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <dl className="divide-y divide-border">
              {facts.map(([label, value]) => (
                <div key={label} className="px-4 py-3.5 sm:px-5">
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd
                    className={`font-display text-[22px] leading-tight font-bold tabular-nums ${value < 0 ? "text-danger" : ""}`}
                  >
                    {show.money(value, main)}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
          {f.kinds.length > 0 ? (
            <SideCard title={W.sums}>
              <ul className="grid gap-y-2.5">
                {f.kinds.map((k) => (
                  <li key={k.kind} className="flex justify-between gap-4">
                    <span className="text-ink-soft">{W.kinds[k.kind]}</span>
                    <span className="whitespace-nowrap tabular-nums">
                      {`${k.amount > 0 ? "+" : ""}${show.amount(k.amount, main)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </SideCard>
          ) : null}
          <SideCard title={W.notes}>
            {f.late.count > 0 ? (
              <p className="mb-2">
                {W.late(f.late.count, show.money(f.late.amount, main))}{" "}
                <Link className={`${link} underline`} href="/invoices?show=overdue">
                  {W.lateSee}
                </Link>
              </p>
            ) : null}
            <ul className="list-disc space-y-1.5 pl-5 text-[15px] text-ink-soft">
              {W.noteList.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </SideCard>
        </div>
      </div>
    </>
  );
}

/** The one sentence the page is for. */
function Answer({ f, days, main, show }: { f: Forecast; days: number; main: string; show: Show }) {
  const limit = show.money(f.limit, main);
  if (!f.low)
    return (
      <Alert tone="success" className="mb-5">
        {f.limit > 0 ? W.neverLimit(days, limit) : W.never(days)}
      </Alert>
    );
  const then = show.money(f.low.after, main);
  return (
    <Alert tone="danger" className="mb-5">
      <p className="font-semibold">
        {f.low.day === f.today ? W.lowToday : W.low(show.longDay(f.low.day))}
      </p>
      {f.low.day === f.today ? null : (
        <p>{f.limit > 0 ? W.lowBelow(then, limit) : W.lowAbout(then)}</p>
      )}
    </Alert>
  );
}

type Item = { id: string; name: string; kind: string; day: string; amount_minor: number };
function Own({
  main,
  country,
  today,
  item,
}: {
  main: string;
  country: string;
  today: string;
  item?: Item;
}) {
  return (
    <DialogForm
      action={saveExpected}
      button={item ? W.edit : W.add}
      {...(item ? { named: item.name } : {})}
      small
      title={item ? W.editTitle : W.addTitle}
    >
      <input type="hidden" name="id" value={item?.id ?? crypto.randomUUID()} />
      <FormField name="kind" label={W.kind} required>
        <Select defaultValue={item?.kind ?? "out"}>
          <option value="out">{W.kindOut}</option>
          <option value="in">{W.kindIn}</option>
        </Select>
      </FormField>
      <FormField name="name" label={W.name} required>
        <Input maxLength={120} autoComplete="off" defaultValue={item?.name} />
      </FormField>
      <AmountField
        name="amount"
        label={W.amountIn(main)}
        value={item ? forInput(item.amount_minor, main, country) : ""}
      />
      <FormField name="day" label={W.date} required>
        <Input type="date" min={today} defaultValue={item?.day} />
      </FormField>
    </DialogForm>
  );
}
