import { todayIso } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { CardHead } from "@/components/card";
import { TaxTabs } from "@/components/kept/tabs";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { groupHref, keptState, loadKeptTaxes, requireKept } from "@/lib/kept";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { pageHref, readPage } from "@/lib/read-page";
import { words } from "@/words";

const W = words.kept;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ page?: string; done?: string }> };
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

/** What was kept back from suppliers, month by month, until the tax office has it (FIN-99). */
export default async function KeptTaxPage({ searchParams }: Props) {
  const { supabase, only } = await requireKept();
  const [params, show, settings] = await Promise.all([searchParams, getShow(), getSettings()]);
  const read = (open: boolean, page: number) =>
    readPage(page, (from, to) => {
      const query = supabase.from("kept_tax_months").select("*", { count: "exact" });
      return (open ? query.gt("open_minor", 0) : query.eq("open_minor", 0))
        .order("month", { ascending: open })
        .order("name")
        .order("tax_id")
        .order("currency")
        .range(from, to);
    });
  const [open, done, taxes] = await Promise.all([
    read(true, pageFrom(params.page)),
    read(false, pageFrom(params.done)),
    loadKeptTaxes(supabase),
  ]);
  const today = todayIso(settings.timezone);
  const table = (
    id: "open" | "done",
    { list, total, page }: typeof open,
    title: string,
    name: "page" | "done",
  ) => (
    <TableScroll
      label={title}
      head={<CardHead id={id} title={title} line={list.length === 0} />}
      foot={
        <Pages
          label={title}
          page={page}
          total={total}
          hrefFor={pageHref("/taxes/kept", {}, { name })}
        />
      }
    >
      {list.length === 0 ? (
        <p className="px-4 py-5 text-muted sm:px-6">{W.openNone}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{W.tax}</Th>
              <Th className="@max-2xl:hidden">{W.office}</Th>
              <Th numeric className="@max-2xl:hidden">
                {W.suppliers}
              </Th>
              {id === "open" ? <Th className="@max-xl:hidden">{W.due}</Th> : null}
              <Th className="@max-md:hidden">{W.state}</Th>
              <Th numeric>{W.amount}</Th>
            </tr>
          </thead>
          <tbody>
            {list.map((g) => {
              const group = {
                tax: g.tax_id ?? "",
                month: g.month ?? "",
                currency: g.currency ?? "",
              };
              const state = keptState({ open: Number(g.open_minor), due: g.due_on }, today);
              const sign = <State look={state.look}>{state.text}</State>;
              return (
                <tr key={`${group.tax}-${group.month}-${group.currency}`}>
                  <Td className="py-1">
                    <Link className={link} href={groupHref(group)}>
                      {W.list(g.name ?? "", show.month(group.month))}
                    </Link>
                    <span className="mb-2 block @md:hidden">{sign}</span>
                  </Td>
                  <Td className="@max-2xl:hidden">{g.authority}</Td>
                  <Td numeric className="@max-2xl:hidden">
                    {show.count(g.lines ?? 0)}
                  </Td>
                  {id === "open" ? (
                    <Td className="whitespace-nowrap @max-xl:hidden">
                      {g.due_on ? show.day(g.due_on) : null}
                    </Td>
                  ) : null}
                  <Td className="@max-md:hidden">{sign}</Td>
                  <Td numeric className="font-semibold whitespace-nowrap">
                    {show.money(id === "open" ? g.open_minor : g.amount_minor, group.currency)}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </TableScroll>
  );
  const kinds = (
    <WriteLink href="/settings/kept-tax" className={buttonVariants({ variant: "secondary" })}>
      {W.kindsLink}
    </WriteLink>
  );
  return (
    <>
      <PageHeader title={W.tabs} description={W.about} actions={only ? null : kinds} />
      <TaxTabs here="/taxes/kept" />
      {only ? <PartNote part="kept_tax" /> : null}
      {open.total + done.total === 0 ? (
        <NothingYet title={W.none} about={taxes.length > 0 ? W.noneAbout : W.noneSetup}>
          {only || taxes.length > 0 ? null : (
            <WriteLink href="/settings/kept-tax" className={buttonVariants({ variant: "accent" })}>
              {W.setup.add}
            </WriteLink>
          )}
        </NothingYet>
      ) : (
        <div className="flex flex-col gap-5">
          {table("open", open, W.open, "page")}
          {done.total > 0 ? table("done", done, W.done, "done") : null}
        </div>
      )}
    </>
  );
}
