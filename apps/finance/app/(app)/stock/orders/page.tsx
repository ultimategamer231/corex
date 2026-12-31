import { todayIso } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { NothingYet, SalesList } from "@/components/selling/list";
import { StockTabs } from "@/components/stock/tabs";
import { Tabs } from "@/components/tabs";
import { getShow } from "@/lib/business";
import { orderName } from "@/lib/orders";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { orderState } from "@/lib/stock";
import { requireStockPage } from "@/lib/stock-access";
import { words } from "@/words";

const W = words.stock;
const O = W.orders;
export const metadata: Metadata = { title: W.tabs.orders };
type Props = { searchParams: Promise<{ page?: string; at?: string; show?: string }> };

export default async function OrdersPage({ searchParams }: Props) {
  const { supabase, state, costs, office } = await requireStockPage();
  if (!costs) redirect("/stock/deliveries");
  const [query, show, settings] = await Promise.all([searchParams, getShow(), getSettings()]);
  const at = openedAt(query.at);
  const done = query.show === "done";
  const today = todayIso(settings.timezone);
  const { list, page, total } = await readPage(pageFrom(query.page), (from, to) =>
    supabase
      .from("purchase_orders")
      .select(
        "id, number, status, expected_on, end_reason, order_date, currency, total_minor, counterparties(name)",
        { count: "exact" },
      )
      .in("status", done ? ["done", "cancelled"] : ["draft", "sent"])
      .lte("created_at", at)
      .order("number", { ascending: false, nullsFirst: true })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  const add = office ? (
    <WriteLink href="/stock/orders/new" className={buttonVariants({ variant: "accent" })}>
      {O.add}
    </WriteLink>
  ) : null;
  return (
    <>
      <PageHeader title={W.tabs.orders} description={O.noneAbout} actions={add} />
      <StockTabs here="orders" costs={costs} />
      {state === "read" ? <PartNote part="stock" /> : null}
      <Tabs
        label={O.states.sent}
        here={done ? "/stock/orders?show=done" : "/stock/orders"}
        tabs={[
          { href: "/stock/orders", label: O.show.open },
          { href: "/stock/orders?show=done", label: O.show.done },
        ]}
      />
      {list.length === 0 ? (
        done ? (
          <p className="text-muted">{O.noneHere}</p>
        ) : (
          <NothingYet title={O.none} about={O.noneAbout}>
            {add}
          </NothingYet>
        )
      ) : (
        <SalesList
          label={W.tabs.orders}
          first={O.number}
          who={O.supplier}
          dayLabel={O.expected}
          amountLabels={[O.total]}
          pages={{
            label: W.tabs.orders,
            page,
            total,
            hrefFor: pageHref("/stock/orders", { show: done ? "done" : undefined }, { at }),
          }}
          rows={list.map((o) => {
            const day = o.expected_on ? show.day(o.expected_on) : "";
            return {
              id: o.id,
              href: `/stock/orders/${o.id}`,
              name: orderName(o.number) ?? O.draft,
              customer: o.counterparties?.name ?? "",
              day,
              dayShort: day && `${O.expected} ${day}`,
              amounts: [show.money(o.total_minor, o.currency)],
              state: orderState(o, today),
            };
          })}
        />
      )}
    </>
  );
}
