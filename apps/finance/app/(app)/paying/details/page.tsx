import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { ConfirmPayee } from "@/components/paying/payee";
import { PayingTabs } from "@/components/paying/tabs";
import { NothingYet } from "@/components/selling/list";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { localDay } from "@/lib/bank/data";
import { getShow } from "@/lib/business";
import { pageFrom } from "@/lib/pages";
import { requirePaying } from "@/lib/paying";
import { pageHref, readPage } from "@/lib/read-page";
import { loadSellingSettings } from "@/lib/selling";
import { words } from "@/words";

const W = words.paying;
const D = W.details;
export const metadata: Metadata = { title: D.title };
type Props = { searchParams: Promise<{ page?: string }> };

/** New payment details of suppliers and employees that wait for a second person (FIN-49). */
export default async function PaymentDetailsPage({ searchParams }: Props) {
  const { supabase, member, office, only } = await requirePaying();
  if (!office) notFound();
  const [{ page: asked }, show, { one_person: alone }] = await Promise.all([
    searchParams,
    getShow(),
    loadSellingSettings(supabase),
  ]);
  const { list, total, page } = await readPage(pageFrom(asked), (from, to) =>
    supabase
      .from("payee_details")
      .select(
        "id, kind, company, branch, holder, number, created_by, created_name, created_at, contact_id, employee_id, counterparties(name), employees(first_name, last_name), replaces:replaces_id(number)",
        { count: "exact" },
      )
      .eq("state", "waiting")
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  const shown = await Promise.all(
    list.map(async (d) => ({
      ...d,
      day: show.day(await localDay(d.created_at)),
      name: d.counterparties?.name ?? `${d.employees?.first_name} ${d.employees?.last_name}`,
      href: d.contact_id
        ? `/counterparties/${d.contact_id}?side=supplier`
        : `/payroll/employees/${d.employee_id}`,
    })),
  );
  return (
    <>
      <PageHeader title={W.title} description={D.about} />
      {only ? <PartNote part="paying" /> : null}
      <PayingTabs here="/paying/details" />
      {shown.length === 0 ? (
        <NothingYet title={D.noneWaiting} about={D.noneWaitingAbout} />
      ) : (
        <TableScroll
          label={D.list}
          foot={
            <Pages
              label={D.list}
              page={page}
              total={total}
              hrefFor={pageHref("/paying/details", {})}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{D.who}</Th>
                <Th>{W.goesTo}</Th>
                <Th>
                  <span className="sr-only">{D.confirm}</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {shown.map((d) => (
                <tr key={d.id} className="align-top">
                  <Td>
                    <Link
                      href={d.href}
                      className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-[3px] hover:decoration-2"
                    >
                      {d.name}
                    </Link>
                    <span className="block text-sm text-muted">
                      {d.contact_id ? D.supplier : D.employee}
                    </span>
                  </Td>
                  <Td className="break-words">
                    <span className="font-semibold tabular-nums">{d.number}</span>
                    <span className="block">{d.holder}</span>
                    <span className="block text-sm text-muted">
                      {[D.kinds[d.kind as keyof typeof D.kinds], d.company, d.branch]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                    {d.replaces ? (
                      <span className="block text-sm text-muted">
                        {D.before(d.replaces.number)}
                      </span>
                    ) : null}
                    {d.created_name ? (
                      <span className="block text-sm text-muted">
                        {D.wrote(d.created_name, d.day)}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="text-right">
                    {d.created_by === member.userId && !alone ? (
                      <span className="text-sm text-muted">{D.ownWork}</span>
                    ) : (
                      <ConfirmPayee d={d} />
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}
