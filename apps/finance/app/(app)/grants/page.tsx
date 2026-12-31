import { todayIso } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { GrantTabs } from "@/components/grants/tabs";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { grantFigures, grantSign, NO_MONEY } from "@/lib/grants";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref, readPage } from "@/lib/read-page";
import { words } from "@/words";

const W = words.grants;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ state?: string; page?: string }> };
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

/** Every grant in the currency of its donor: what came, what was spent, and what is left (FIN-60). */
export default async function GrantsPage({ searchParams }: Props) {
  const { supabase, office, only } = await requirePartPage("grants");
  const [query, show, settings] = await Promise.all([searchParams, getShow(), getSettings()]);
  const today = todayIso(settings.timezone);
  const done = query.state === "done";
  const { list, page, total } = await readPage(pageFrom(query.page), (from, to) =>
    supabase
      .from("grants")
      .select(
        "id, name, code, currency, amount_minor, ends_on, report_on, state, counterparties(name)",
        {
          count: "exact",
        },
      )
      .eq("state", done ? "done" : "open")
      .order("name")
      .order("id")
      .range(from, to),
  );
  const figures = await grantFigures(
    supabase,
    list.map((g) => g.id),
  );
  const add = office ? (
    <WriteLink href="/grants/new" className={buttonVariants({ variant: "accent" })}>
      {W.add}
    </WriteLink>
  ) : null;
  return (
    <>
      <PageHeader title={W.title} description={W.about} actions={add} />
      {only ? <PartNote part="grants" /> : null}
      <GrantTabs here={done ? "/grants?state=done" : "/grants"} />
      {list.length === 0 ? (
        done ? (
          <p className="text-muted">{W.noneDone}</p>
        ) : (
          <NothingYet title={W.none} about={W.noneAbout}>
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
              hrefFor={pageHref("/grants", { state: done ? "done" : undefined })}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.name}</Th>
                <Th className="@max-4xl:hidden">{W.ends}</Th>
                <Th numeric className="@max-3xl:hidden">
                  {W.agreed}
                </Th>
                <Th numeric className="@max-3xl:hidden">
                  {W.received}
                </Th>
                <Th numeric className="@max-xl:hidden">
                  {W.spent}
                </Th>
                <Th numeric>{W.left}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((g) => {
                const f = figures.get(g.id) ?? NO_MONEY;
                const sign = grantSign(g, today);
                const under = [g.counterparties?.name, g.code].filter(Boolean).join(", ");
                return (
                  <tr key={g.id}>
                    <Td className="py-1">
                      <span className="flex flex-wrap items-center gap-x-2.5">
                        <Link className={link} href={`/grants/${g.id}`}>
                          {g.name}
                        </Link>
                        {sign.look === "quiet" || sign.look === "done" ? null : (
                          <State look={sign.look}>{sign.label}</State>
                        )}
                      </span>
                      {under ? (
                        <span className="block pb-2 text-sm text-muted">{under}</span>
                      ) : null}
                    </Td>
                    <Td className="whitespace-nowrap @max-4xl:hidden">
                      {g.ends_on ? show.day(g.ends_on) : ""}
                    </Td>
                    <Td numeric className="@max-3xl:hidden">
                      {g.amount_minor === null ? "" : show.amount(g.amount_minor, g.currency)}
                    </Td>
                    <Td numeric className="@max-3xl:hidden">
                      {show.amount(f.came, g.currency)}
                    </Td>
                    <Td numeric className="@max-xl:hidden">
                      {show.amount(f.spent, g.currency)}
                    </Td>
                    <Td numeric className="font-semibold">
                      {show.money((g.amount_minor ?? f.came) - f.spent, g.currency)}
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
