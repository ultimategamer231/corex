import { WriteLink } from "@/components/reads";
import { todayIso } from "@corex/product/format";
import { selectAll } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { pageHref, readPage } from "@/lib/read-page";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.books;
export const metadata: Metadata = { title: W.chart };

type Type = keyof typeof W.types;
type Props = { searchParams: Promise<{ type?: string; page?: string }> };

export default async function ChartPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(READERS);
  const [business, settings, show, params] = await Promise.all([
    getBusiness(),
    getSettings(),
    getShow(),
    searchParams,
  ]);
  const currency = business.main_currency;
  const today = todayIso(settings.timezone);
  const types = Object.keys(W.types) as Type[];
  const type = types.find((t) => t === params.type);
  const [accounts, totals] = await Promise.all([
    readPage(pageFrom(params.page), (from, to) => {
      const query = supabase
        .from("chart_accounts")
        .select("id, code, name, type, active", { count: "exact" });
      return (type ? query.eq("type", type) : query).order("code").range(from, to);
    }),
    selectAll((from, to) =>
      supabase
        .rpc("account_totals", { p_from: null as unknown as string, p_to: today })
        .order("account_id")
        .range(from, to),
    ),
  ]);
  const balances = new Map(
    totals.map((t) => [t.account_id, Number(t.debit_minor) - Number(t.credit_minor)]),
  );
  // What a business owns and what it costs stand on the left side, the rest on the right.
  const balanceOf = (id: string, kind: string) =>
    (kind === "asset" || kind === "cost" ? 1 : -1) * (balances.get(id) ?? 0);
  return (
    <>
      <PageHeader
        title={W.chart}
        description={W.chartAbout(show.day(today), currency)}
        actions={
          <WriteLink href="/starting-balances" className={buttonVariants({ variant: "secondary" })}>
            {words.starting.title}
          </WriteLink>
        }
      />
      <Filters label={W.show}>
        <div className="flex w-64 max-w-full flex-col gap-1.5">
          <Label htmlFor="type">{W.type}</Label>
          <Select id="type" name="type" defaultValue={type ?? ""}>
            <option value="">{W.all}</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {W.types[t]}
              </option>
            ))}
          </Select>
        </div>
      </Filters>
      <TableScroll
        label={W.chart}
        foot={
          <Pages
            label={W.chart}
            page={accounts.page}
            total={accounts.total}
            hrefFor={pageHref("/chart", { type })}
          />
        }
      >
        <Table>
          <thead>
            <tr>
              <Th>{W.code}</Th>
              <Th>{W.name}</Th>
              <Th className="@max-xl:hidden">{W.type}</Th>
              <Th numeric>{W.balanceIn(currency)}</Th>
            </tr>
          </thead>
          <tbody>
            {accounts.list.map((a) => (
              <tr key={a.id}>
                <Td className="text-muted">{a.code}</Td>
                <Td className="font-medium">
                  {a.name}
                  {a.active ? null : (
                    <State look="quiet" className="ml-2.5">
                      {W.notUsed}
                    </State>
                  )}
                </Td>
                <Td className="min-w-40 text-muted @max-xl:hidden">{W.types[a.type as Type]}</Td>
                <Td numeric>{show.amount(balanceOf(a.id, a.type), currency)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
    </>
  );
}
