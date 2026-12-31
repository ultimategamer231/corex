import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { DeliveryForm, FreeDeliveryForm } from "@/components/stock/delivery-form";
import { getBusiness } from "@/lib/business";
import { loadCounterparties } from "@/lib/finance";
import { plainNumber } from "@/lib/form-starts";
import { getSettings } from "@/lib/org";
import { loadCurrencies } from "@/lib/sale-form";
import { loadExpected, loadGoods, ordersOf, stillComes } from "@/lib/stock";
import { requireStockPage } from "@/lib/stock-access";
import { words } from "@/words";

const W = words.stock.deliveries;
export const metadata: Metadata = { title: W.add };
type Props = { searchParams: Promise<{ order?: string }> };

/** Goods that came: ticked off an order, or for the office also without one. */
export default async function NewDeliveryPage({ searchParams }: Props) {
  const { supabase, keeps, office } = await requireStockPage();
  const [{ order: asked }, settings, business] = await Promise.all([
    searchParams,
    getSettings(),
    getBusiness(),
  ]);
  const { country, main_currency: main } = business;
  const today = todayIso(settings.timezone);
  const back = { href: "/stock/deliveries", label: words.stock.tabs.deliveries };
  const [order] = isUuid(asked) ? ordersOf(await loadExpected(supabase, asked)) : [];
  if (!keeps || (asked && (!order || order.open === 0)) || (!order && !office))
    redirect("/stock/deliveries");
  if (order)
    return (
      <>
        <PageHeader
          title={W.add}
          back={back}
          description={W.ofOrder(order.number, order.supplier)}
        />
        <DeliveryForm
          id={crypto.randomUUID()}
          country={country}
          today={today}
          order={order.id}
          lines={order.lines.map((l) => ({
            id: l.line_id,
            name: l.description,
            unit: l.unit,
            ordered: l.ordered,
            came: l.came,
            start: stillComes(l) > 0 ? plainNumber(stillComes(l), country) : "",
          }))}
        />
      </>
    );
  const [contacts, goods, currencies] = await Promise.all([
    loadCounterparties(supabase),
    loadGoods(supabase, today, false),
    loadCurrencies(),
  ]);
  if (goods.length === 0) redirect("/stock");
  return (
    <>
      <PageHeader title={W.free} back={back} description={W.freeAbout} />
      <FreeDeliveryForm
        id={crypto.randomUUID()}
        today={today}
        suppliers={contacts
          .filter((c) => c.active && c.type !== "customer")
          .map(({ id, name }) => ({ id, name }))}
        goods={goods.map(({ id, name }) => ({ id, name }))}
        currencies={currencies}
        main={main}
      />
    </>
  );
}
