import { WriteLink } from "@/components/reads";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { lookOf, stateOf } from "@/lib/days";
import { pageFrom, pageOf } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.days;
export const metadata: Metadata = { title: W.title };

type Props = { searchParams: Promise<{ page?: string; at?: string; shops?: string }> };

export default async function DaysPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(READERS);
  const [params, show] = await Promise.all([searchParams, getShow()]);
  const at = openedAt(params.at);
  const [shops, open, days] = await Promise.all([
    supabase
      .from("day_shops")
      .select("id, name, currency")
      .order("name")
      .order("id")
      .limit(1000)
      .then(rows),
    supabase.from("day_names_open").select("shop_id").limit(1000).then(rows),
    readPage(pageFrom(params.page), (from, to) =>
      supabase
        .from("day_totals")
        .select("id, day, total_minor, status, waits_for, day_shops(name, currency)", {
          count: "exact",
        })
        .lte("received_at", at)
        .order("day", { ascending: false })
        .order("received_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
  if (shops.length === 0)
    return (
      <>
        <PageHeader title={W.title} description={W.about} />
        <NothingYet title={W.none} about={W.noneAbout} />
      </>
    );
  const missing = (id: string) => open.filter((o) => o.shop_id === id).length;
  // Those that need somebody stand first.
  const sorted = [...shops].sort((a, b) => missing(b.id) - missing(a.id));
  return (
    <>
      <PageHeader title={W.title} description={W.about} />
      <div className="flex flex-col gap-5">
        <Card aria-labelledby="shops">
          <CardHead id="shops" title={W.shops} line />
          <ul className="divide-y divide-border">
            {pageOf(sorted, pageFrom(params.shops)).map((s) => {
              const n = missing(s.id);
              return (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6"
                >
                  <div>
                    <p className="font-semibold">
                      {s.name}, {s.currency}
                    </p>
                    <p className="text-[15px] text-muted">{n > 0 ? W.open(n) : W.ready}</p>
                  </div>
                  <WriteLink
                    href={`/day-totals/shops/${s.id}`}
                    aria-label={`${n > 0 ? W.choose : W.change}: ${s.name}, ${s.currency}`}
                    className={buttonVariants({
                      variant: n > 0 ? "accent" : "secondary",
                      size: "sm",
                    })}
                  >
                    {n > 0 ? W.choose : W.change}
                  </WriteLink>
                </li>
              );
            })}
          </ul>
          <Pages
            label={W.shops}
            page={pageFrom(params.shops)}
            total={shops.length}
            hrefFor={pageHref("/day-totals", { page: params.page }, { name: "shops" })}
          />
        </Card>
        <TableScroll
          label={W.title}
          foot={
            <Pages
              label={W.title}
              page={days.page}
              total={days.total}
              hrefFor={pageHref("/day-totals", { shops: params.shops }, { at })}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.day}</Th>
                <Th>{W.shop}</Th>
                <Th>{W.state}</Th>
                <Th numeric>{W.received}</Th>
              </tr>
            </thead>
            <tbody>
              {days.list.map((d) => {
                const state = stateOf(d);
                return (
                  <tr key={d.id}>
                    <Td className="py-0 whitespace-nowrap">
                      <Link
                        href={`/day-totals/${d.id}`}
                        className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2"
                      >
                        {show.day(d.day)}
                      </Link>
                    </Td>
                    <Td>{d.day_shops.name}</Td>
                    <Td>
                      <State look={lookOf(state)}>{W.states[state]}</State>
                    </Td>
                    <Td numeric>{show.money(d.total_minor, d.day_shops.currency)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableScroll>
      </div>
    </>
  );
}
