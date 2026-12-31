import { selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page-head";
import { OrderForm } from "@/components/stock/order-form";
import { loadBillBasics } from "@/lib/bill-form";
import { getShow } from "@/lib/business";
import { lowOrder, newOrder } from "@/lib/orders";
import { loadGoods } from "@/lib/stock";
import { requireStockOffice } from "@/lib/stock-access";
import { words } from "@/words";

const W = words.stock.orders;
export const metadata: Metadata = { title: W.add };
type Props = { searchParams: Promise<{ low?: string; supplier?: string }> };

/** An empty order, or one with everything that is low. */
export default async function NewOrderPage({ searchParams }: Props) {
  const { supabase } = await requireStockOffice();
  const [{ low, supplier }, basics] = await Promise.all([
    searchParams,
    loadBillBasics(supabase, { office: true, show: await getShow() }),
  ]);
  const start =
    low === "yes"
      ? lowOrder(
          basics,
          await loadGoods(supabase, basics.today, false),
          basics.form.items,
          await selectAll((from, to) =>
            supabase
              .rpc("last_prices", { p_currency: basics.form.main })
              .order("item_id")
              .range(from, to),
          ),
        )
      : newOrder(basics, supplier);
  const { goods: _goods, maxMb: _maxMb, main: _main, ...form } = basics.form;
  return (
    <>
      <PageHeader title={W.add} back={{ href: "/stock/orders", label: words.stock.tabs.orders }} />
      {low === "yes" ? (
        <Alert tone="info" className="mb-5">
          {W.copyLow}
        </Alert>
      ) : null}
      <OrderForm {...form} id={crypto.randomUUID()} start={start} />
    </>
  );
}
