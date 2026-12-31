import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { OrderForm } from "@/components/stock/order-form";
import { loadBillBasics } from "@/lib/bill-form";
import { getShow } from "@/lib/business";
import { loadOrder, orderValues } from "@/lib/orders";
import { requireStockOffice } from "@/lib/stock-access";
import { words } from "@/words";

const W = words.stock.orders;
export const metadata: Metadata = { title: W.edit };

export default async function EditOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireStockOffice();
  const { id } = await params;
  const order = isUuid(id) ? await loadOrder(supabase, id) : null;
  if (!order) notFound();
  if (order.status !== "draft") redirect(`/stock/orders/${id}`);
  const basics = await loadBillBasics(supabase, {
    office: true,
    show: await getShow(),
    keep: order,
  });
  const { goods: _goods, maxMb: _maxMb, main: _main, ...form } = basics.form;
  return (
    <>
      <PageHeader title={W.edit} back={{ href: `/stock/orders/${id}`, label: W.draft }} />
      <OrderForm {...form} id={id} start={orderValues(order, basics)} editing />
    </>
  );
}
