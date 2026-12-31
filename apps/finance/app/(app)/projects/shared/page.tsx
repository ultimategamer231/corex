import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { Tabs } from "@/components/tabs";
import { getShow } from "@/lib/business";
import { keyText, loadShared } from "@/lib/grants";
import { pageFrom } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref, readPage } from "@/lib/read-page";
import { words } from "@/words";

const W = words.shared;
const P = words.projects;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ page?: string }> };

/** Costs that several projects or grants pay together, with the key that counts now (FIN-61). */
export default async function SharedPage({ searchParams }: Props) {
  const { supabase, office, only } = await requirePartPage("projects");
  const [query, show] = await Promise.all([searchParams, getShow()]);
  const { list, page, total } = await readPage(pageFrom(query.page), (from, to) =>
    supabase
      .from("projects")
      .select("id", { count: "exact" })
      .eq("kind", "shared")
      .order("state", { ascending: false })
      .order("name")
      .order("id")
      .range(from, to),
  );
  const costs = await loadShared(
    supabase,
    list.map((p) => p.id),
  );
  const add = office ? (
    <WriteLink href="/projects/shared/new" className={buttonVariants({ variant: "accent" })}>
      {W.add}
    </WriteLink>
  ) : null;
  return (
    <>
      <PageHeader title={P.title} description={W.about} actions={add} />
      {only ? <PartNote part="projects" /> : null}
      <Tabs
        label={P.title}
        here="/projects/shared"
        tabs={[
          { href: "/projects", label: P.tabs.open },
          { href: "/projects?state=done", label: P.tabs.done },
          { href: "/projects/shared", label: W.title },
        ]}
      />
      {costs.length === 0 ? (
        <NothingYet title={W.none} about={W.noneAbout}>
          {add}
        </NothingYet>
      ) : (
        <TableScroll
          label={W.title}
          foot={
            <Pages
              label={W.title}
              page={page}
              total={total}
              hrefFor={pageHref("/projects/shared", {})}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.name}</Th>
                <Th>{W.how}</Th>
              </tr>
            </thead>
            <tbody>
              {costs.map((c) => (
                <tr key={c.id}>
                  <Td className="py-1">
                    <span className="flex flex-wrap items-center gap-x-2.5">
                      <Link
                        href={`/projects/shared/${c.id}`}
                        className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline"
                      >
                        {c.name}
                      </Link>
                      {c.state === "open" ? null : <State look="quiet">{W.notInUse}</State>}
                    </span>
                  </Td>
                  <Td>{c.keys[0] ? keyText(c.keys[0].parts, show) : ""}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}
