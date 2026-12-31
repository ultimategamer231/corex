import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { NothingYet } from "@/components/selling/list";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { Tabs } from "@/components/tabs";
import { getBusiness, getShow } from "@/lib/business";
import { resultWords } from "@/lib/report-request";
import { timeText } from "@/lib/hours";
import { pageFrom } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { NO_FIGURES, projectFigures } from "@/lib/projects";
import { pageHref, readPage } from "@/lib/read-page";
import type { Basis } from "@/lib/report-request";
import { words } from "@/words";

const W = words.projects;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ state?: string; page?: string }> };
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

/** Every job with what it earned, what it cost and what is left (F17). */
export default async function ProjectsPage({ searchParams }: Props) {
  const { supabase, office, only } = await requirePartPage("projects");
  const [query, show, business] = await Promise.all([searchParams, getShow(), getBusiness()]);
  const state = query.state === "done" ? "done" : "open";
  const { list, page, total } = await readPage(pageFrom(query.page), (from, to) =>
    supabase
      .from("projects")
      .select("id, name, code, counterparties(name)", { count: "exact" })
      .eq("kind", "project")
      .eq("state", state)
      .order("name")
      .order("id")
      .range(from, to),
  );
  const basis = business.report_basis as Basis;
  const figures = await projectFigures(
    supabase,
    list.map((p) => p.id),
    basis,
  );
  const main = business.main_currency;
  const add = office ? (
    <WriteLink href="/projects/new" className={buttonVariants({ variant: "accent" })}>
      {W.add}
    </WriteLink>
  ) : null;
  const here = state === "done" ? "/projects?state=done" : "/projects";
  return (
    <>
      <PageHeader title={W.title} description={W.about} actions={add} />
      {only ? <PartNote part="projects" /> : null}
      <Tabs
        label={W.title}
        here={here}
        tabs={[
          { href: "/projects", label: W.tabs.open },
          { href: "/projects?state=done", label: W.tabs.done },
          { href: "/projects/shared", label: words.shared.title },
        ]}
      />
      {list.length === 0 ? (
        state === "done" ? (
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
              hrefFor={pageHref("/projects", { state: state === "done" ? "done" : undefined })}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.name}</Th>
                <Th className="@max-3xl:hidden">{W.customer}</Th>
                <Th numeric className="@max-3xl:hidden">
                  {W.hours}
                </Th>
                <Th numeric className="@max-xl:hidden">
                  {W.income}
                </Th>
                <Th numeric className="@max-xl:hidden">
                  {W.costs}
                </Th>
                <Th numeric>{resultWords(business.kind).good}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const f = figures.get(p.id) ?? NO_FIGURES;
                return (
                  <tr key={p.id}>
                    <Td className="py-1">
                      <Link className={link} href={`/projects/${p.id}`}>
                        {p.name}
                      </Link>
                      <span className="block pb-2 text-sm text-muted @3xl:hidden">
                        {[p.code, p.counterparties?.name].filter(Boolean).join(", ")}
                      </span>
                      {p.code ? (
                        <span className="block pb-2 text-sm text-muted @max-3xl:hidden">
                          {p.code}
                        </span>
                      ) : null}
                    </Td>
                    <Td className="@max-3xl:hidden">{p.counterparties?.name}</Td>
                    <Td numeric className="@max-3xl:hidden">
                      {f.minutes > 0 ? timeText(f.minutes) : ""}
                    </Td>
                    <Td numeric className="@max-xl:hidden">
                      {show.amount(f.income, main)}
                    </Td>
                    <Td numeric className="@max-xl:hidden">
                      {show.amount(f.cost, main)}
                    </Td>
                    <Td numeric className="font-semibold">
                      {show.money(f.income - f.cost, main)}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableScroll>
      )}
      {list.length > 0 ? <p className="mt-3 text-sm text-muted">{W.counted[basis]}</p> : null}
    </>
  );
}
