import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/page-head";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { documentOf, journalEntry } from "@/lib/journal";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.books;
export const metadata: Metadata = { title: W.journal };

type Props = { params: Promise<{ id: string }> };

export default async function EntryPage({ params }: Props) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [entry, business, show] = await Promise.all([
    journalEntry(supabase, id),
    getBusiness(),
    getShow(),
  ]);
  if (!entry) notFound();
  const currency = business.main_currency;
  const document = documentOf(entry);
  return (
    <>
      <PageHeader
        title={W.entry(String(entry.number))}
        back={{ href: "/journal", label: W.back }}
        description={
          <>
            {show.longDay(entry.date)}
            {`. ${entry.what}`}
          </>
        }
        actions={
          document ? (
            <Link href={document} className={buttonVariants({ variant: "secondary" })}>
              {W.document}
            </Link>
          ) : null
        }
      />
      {entry.corrects ? (
        <p className="border-danger-edge mb-4 rounded-lg border bg-danger-subtle px-4 py-3 text-danger">
          <Link href={`/journal/${entry.corrects.id}`} className="font-semibold underline">
            {W.corrects(String(entry.corrects.number))}
          </Link>
          {entry.reason ? `. ${entry.reason}` : null}
        </p>
      ) : null}
      <TableScroll label={W.entry(String(entry.number))}>
        <Table>
          <thead>
            <tr>
              <Th>{W.account}</Th>
              <Th numeric>{W.inCurrency}</Th>
              <Th numeric>{`${W.debit}, ${currency}`}</Th>
              <Th numeric>{`${W.credit}, ${currency}`}</Th>
            </tr>
          </thead>
          <tbody>
            {entry.lines.map((l) => (
              <tr key={l.line_no}>
                <Td>
                  <span className="mr-2.5 text-muted">{l.code}</span>
                  {l.account}
                  {l.contact ? <span className="block text-sm text-muted">{l.contact}</span> : null}
                </Td>
                <Td numeric className="text-muted">
                  {l.currency === currency ? "" : show.money(l.minor, l.currency)}
                </Td>
                <Td numeric>{l.debit > 0 ? show.amount(l.debit, currency) : ""}</Td>
                <Td numeric>{l.credit > 0 ? show.amount(l.credit, currency) : ""}</Td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <Td>{W.total}</Td>
              <Td />
              <Td numeric>{show.amount(entry.amount, currency)}</Td>
              <Td numeric>
                {show.amount(
                  entry.lines.reduce((s, l) => s + l.credit, 0),
                  currency,
                )}
              </Td>
            </tr>
          </tfoot>
        </Table>
      </TableScroll>
    </>
  );
}
