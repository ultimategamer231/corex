import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { loanState } from "@/lib/loans";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref, readPage } from "@/lib/read-page";
import { words } from "@/words";

const W = words.loans;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ show?: string; page?: string }> };
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

/** What the business borrowed, and which payment comes next (FIN-56). */
export default async function LoansPage({ searchParams }: Props) {
  const { supabase, office, only } = await requirePartPage("loans");
  const [query, show, settings] = await Promise.all([searchParams, getShow(), getSettings()]);
  const today = todayIso(settings.timezone);
  const which = query.show === "ended" || query.show === "all" ? query.show : "open";
  const [any, open, loans] = await Promise.all([
    supabase.from("loans").select("id").limit(1).then(rows),
    supabase.rpc("loans_open").then(rows),
    readPage(pageFrom(query.page), (from, to) => {
      let q = supabase
        .from("loan_list")
        .select("id, name, contact_name, currency, left_minor, state, next_on, next_minor", {
          count: "exact",
        });
      if (which === "open") q = q.eq("state", "running");
      if (which === "ended") q = q.in("state", ["done", "waived"]);
      return q
        .order("next_on", { ascending: true, nullsFirst: false })
        .order("name")
        .order("id")
        .range(from, to);
    }),
  ]);
  const rest = open.filter((o) => o.minor > 0);
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        actions={
          office && any.length > 0 ? (
            <WriteLink href="/loans/new" className={buttonVariants({ variant: "accent" })}>
              {W.add}
            </WriteLink>
          ) : null
        }
      />
      {only ? <PartNote part="loans" /> : null}
      {rest.length > 0 && !only ? (
        <Alert tone="info" className="mb-5">
          {W.inBooks(rest.map((o) => show.money(o.minor, o.currency)).join(", "))}{" "}
          {office ? (
            <WriteLink
              href="/loans/new?got=books"
              className="inline-flex min-h-11 items-center font-semibold underline"
            >
              {W.addBooks}
            </WriteLink>
          ) : null}
        </Alert>
      ) : null}
      {any.length === 0 ? (
        <NothingYet title={W.none} about={office ? W.noneAbout : W.noneRead}>
          {office ? (
            <WriteLink href="/loans/new" className={buttonVariants({ variant: "accent" })}>
              {W.add}
            </WriteLink>
          ) : null}
        </NothingYet>
      ) : (
        <>
          <Filters label={W.filter}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="show">{W.show}</Label>
              <Select id="show" name="show" defaultValue={which === "open" ? "" : which}>
                <option value="">{W.shows.open}</option>
                <option value="ended">{W.shows.ended}</option>
                <option value="all">{W.shows.all}</option>
              </Select>
            </div>
          </Filters>
          {loans.list.length === 0 ? (
            <p className="text-muted">{W.noneHere}</p>
          ) : (
            <TableScroll
              label={W.title}
              foot={
                <Pages
                  label={W.title}
                  page={loans.page}
                  total={loans.total}
                  hrefFor={pageHref("/loans", { show: which === "open" ? undefined : which })}
                />
              }
            >
              <Table>
                <thead>
                  <tr>
                    <Th>{W.loan}</Th>
                    <Th className="@max-xl:hidden">{W.next}</Th>
                    <Th numeric className="@max-2xl:hidden">
                      {W.payment}
                    </Th>
                    <Th className="@max-lg:hidden">{W.state}</Th>
                    <Th numeric>{W.left}</Th>
                  </tr>
                </thead>
                <tbody>
                  {loans.list.map((l) => {
                    const sign = loanState(l, today);
                    return (
                      <tr key={l.id}>
                        <Td className="py-1">
                          <Link className={link} href={`/loans/${l.id}`}>
                            {l.name}
                          </Link>
                          {l.contact_name ? (
                            <span className="block pb-2 text-sm text-muted">{l.contact_name}</span>
                          ) : null}
                        </Td>
                        <Td className="whitespace-nowrap @max-xl:hidden">
                          {l.next_on ? show.day(l.next_on) : ""}
                        </Td>
                        <Td numeric className="@max-2xl:hidden">
                          {l.next_minor ? show.money(l.next_minor, l.currency) : ""}
                        </Td>
                        <Td className="@max-lg:hidden">
                          <State look={sign.look}>{sign.label}</State>
                        </Td>
                        <Td numeric className="font-semibold">
                          {show.money(l.left_minor, l.currency)}
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableScroll>
          )}
        </>
      )}
    </>
  );
}
