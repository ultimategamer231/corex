import { WriteLink } from "@/components/reads";
import { todayIso } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page-head";
import { NothingYet, SalesList } from "@/components/selling/list";
import { SellingTabs } from "@/components/selling/tabs";
import { getShow } from "@/lib/business";
import { fullName } from "@/lib/invoice-name";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { quoteState, requireSalesReader } from "@/lib/selling";
import { words } from "@/words";

const W = words.selling;
export const metadata: Metadata = { title: W.tab.quotes };
type Props = { searchParams: Promise<{ page?: string; at?: string }> };

export default async function QuotesPage({ searchParams }: Props) {
  const { supabase } = await requireSalesReader();
  const [params, settings, show] = await Promise.all([searchParams, getSettings(), getShow()]);
  const at = openedAt(params.at);
  const today = todayIso(settings.timezone);
  const { list, total, page } = await readPage(pageFrom(params.page), (from, to) =>
    supabase
      .from("quotes")
      .select(
        "id, number, prefix, currency, status, valid_until, invoice_id, total_minor, counterparties(name)",
        { count: "exact" },
      )
      .lte("created_at", at)
      .order("number", { ascending: false, nullsFirst: true })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  const newOne = (
    <WriteLink className={buttonVariants({ variant: "accent" })} href="/invoices/quotes/new">
      {W.newQuote}
    </WriteLink>
  );
  return (
    <>
      <PageHeader title={W.tab.quotes} description={W.noQuotesAbout} actions={newOne} />
      <SellingTabs here="quotes" />
      {list.length === 0 ? (
        <NothingYet title={W.noQuotes} about={W.noQuotesAbout}>
          {newOne}
        </NothingYet>
      ) : (
        <SalesList
          label={W.tab.quotes}
          dayLabel={W.valid}
          amountLabels={[W.total]}
          pages={{
            label: W.tab.quotes,
            page,
            total,
            hrefFor: pageHref("/invoices/quotes", {}, { at }),
          }}
          rows={list.map((q) => {
            const until = q.valid_until ? show.day(q.valid_until) : "";
            return {
              id: q.id,
              href: `/invoices/quotes/${q.id}`,
              name: q.number ? fullName(q.prefix, q.number) : W.noNumber,
              customer: q.counterparties?.name ?? "",
              day: until,
              dayShort: until && W.validUntil(until),
              amounts: [show.money(q.total_minor, q.currency)],
              state: quoteState(q, today),
            };
          })}
        />
      )}
    </>
  );
}
