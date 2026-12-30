import type { Metadata } from "next";
import { PageHeader } from "@/components/page-head";
import { NothingYet, SalesList } from "@/components/selling/list";
import { SellingTabs } from "@/components/selling/tabs";
import { getShow } from "@/lib/business";
import { fullName } from "@/lib/invoice-name";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { requireSalesReader } from "@/lib/selling";
import { words } from "@/words";

const W = words.selling;
export const metadata: Metadata = { title: W.tab.creditNotes };
type Props = { searchParams: Promise<{ page?: string; at?: string }> };

export default async function CreditNotesPage({ searchParams }: Props) {
  const { supabase } = await requireSalesReader();
  const [params, show] = await Promise.all([searchParams, getShow()]);
  const at = openedAt(params.at);
  const { list, total, page } = await readPage(pageFrom(params.page), (from, to) =>
    supabase
      .from("credit_notes")
      .select(
        "id, number, prefix, currency, status, issue_date, total_minor, counterparties(name)",
        {
          count: "exact",
        },
      )
      .lte("created_at", at)
      .order("number", { ascending: false })
      .range(from, to),
  );
  return (
    <>
      <PageHeader title={W.tab.creditNotes} description={W.noCreditNotesAbout} />
      <SellingTabs here="creditNotes" />
      {list.length === 0 ? (
        <NothingYet title={W.noCreditNotes} about={W.noCreditNotesAbout} />
      ) : (
        <SalesList
          label={W.tab.creditNotes}
          dayLabel={W.day}
          amountLabels={[W.total]}
          pages={{
            label: W.tab.creditNotes,
            page,
            total,
            hrefFor: pageHref("/invoices/credit-notes", {}, { at }),
          }}
          rows={list.map((k) => ({
            id: k.id,
            href: `/invoices/credit-notes/${k.id}`,
            name: fullName(k.prefix, k.number),
            customer: k.counterparties?.name ?? "",
            day: show.day(k.issue_date),
            dayShort: show.day(k.issue_date),
            amounts: [show.money(k.total_minor, k.currency)],
            state:
              k.status === "void"
                ? { look: "quiet", label: W.state.void }
                : { look: "done", label: words.papers.credited },
          }))}
        />
      )}
    </>
  );
}
