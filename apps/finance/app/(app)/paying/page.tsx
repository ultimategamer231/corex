import { buttonVariants } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { PayingTabs } from "@/components/paying/tabs";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { pageFrom } from "@/lib/pages";
import { requirePaying, RUN_LOOK, type RunState } from "@/lib/paying";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { words } from "@/words";

const W = words.paying;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ state?: string; page?: string; at?: string }> };

export default async function PaymentRunsPage({ searchParams }: Props) {
  const { supabase, change, only, office } = await requirePaying();
  const [params, show] = await Promise.all([searchParams, getShow()]);
  const wanted = params.state && params.state in W.states ? params.state : undefined;
  const at = openedAt(params.at);
  const { list, total, page } = await readPage(pageFrom(params.page), (from, to) => {
    let query = supabase
      .from("payment_runs")
      .select("id, number, pay_on, currency, state, total_minor, people, accounts(name)", {
        count: "exact",
      })
      .lte("created_at", at);
    if (wanted) query = query.eq("state", wanted);
    return query.order("number", { ascending: false }).range(from, to);
  });
  const add = change ? (
    <Link className={buttonVariants({ variant: "accent" })} href="/paying/new">
      {W.add}
    </Link>
  ) : null;
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        actions={total > 0 || wanted ? add : null}
      />
      {only ? <PartNote part="paying" /> : null}
      {office ? <PayingTabs here="/paying" /> : null}
      {total > 0 || wanted ? (
        <Filters label={W.show}>
          <div className="flex w-60 flex-col gap-1.5">
            <Label htmlFor="state">{W.show}</Label>
            <Select id="state" name="state" defaultValue={wanted ?? ""}>
              <option value="">{W.everything}</option>
              {Object.entries(W.states).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        </Filters>
      ) : null}
      {list.length === 0 ? (
        wanted ? (
          <NothingYet title={W.noneHere} about={W.noneHereAbout} />
        ) : (
          <NothingYet title={W.none} about={change ? W.noneAbout : W.noneRead}>
            {add}
          </NothingYet>
        )
      ) : (
        <TableScroll
          label={W.title}
          foot={
            <Pages
              label={W.title}
              page={page}
              total={total}
              hrefFor={pageHref("/paying", { state: wanted }, { at })}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.run}</Th>
                <Th className="@max-xl:hidden">{W.day}</Th>
                <Th className="@max-2xl:hidden">{W.from}</Th>
                <Th numeric className="@max-2xl:hidden">
                  {W.people}
                </Th>
                <Th numeric>{W.total}</Th>
                <Th>{W.state}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const state = r.state as RunState;
                return (
                  <tr key={r.id}>
                    <Td>
                      <Link
                        href={`/paying/${r.id}`}
                        className="inline-flex min-h-11 items-center font-semibold whitespace-nowrap text-primary underline underline-offset-[3px] hover:decoration-2"
                      >
                        {W.name(show.count(r.number))}
                      </Link>
                      <span className="block text-sm text-muted @xl:hidden">
                        {show.day(r.pay_on)}
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap @max-xl:hidden">{show.day(r.pay_on)}</Td>
                    <Td className="@max-2xl:hidden">{r.accounts.name}</Td>
                    <Td numeric className="@max-2xl:hidden">
                      {show.count(r.people)}
                    </Td>
                    <Td numeric className="font-semibold">
                      {show.money(r.total_minor, r.currency)}
                    </Td>
                    <Td>
                      <State look={RUN_LOOK[state]}>{W.states[state]}</State>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}
