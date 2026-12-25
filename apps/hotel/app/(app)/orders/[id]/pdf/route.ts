import { renderGuestBillPdf } from "@corex/pdf";
import { isUuid } from "@corex/product/ids";
import { pdfResponse, toMoney } from "@corex/product/pdf";
import { rows, selectAll } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { shortDay } from "@/lib/days";
import { requireFeature } from "@/lib/feature-state";
import { methodName } from "@/lib/money";
import { getOrderLines } from "@/lib/order-data";
import { getSettings, letterhead } from "@/lib/org";
import { BAR, OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** The bill of a table, before or after it is paid. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles([...OFFICE, ...BAR]);
  await requireFeature("restaurant");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [order, { lines }, settings] = await Promise.all([
    supabase.from("order_list").select("*").eq("id", id).maybeSingle().then(rows),
    getOrderLines(id),
    getSettings(),
  ]);
  if (!order) notFound();
  const { bill_id } = order;
  const payments = bill_id
    ? await selectAll((from, to) =>
        supabase
          .from("bill_payments")
          .select("id, kind, method, currency, amount_minor, counts_minor, receipt, day")
          .eq("bill_id", bill_id)
          .neq("state", "not_found")
          .order("taken_at")
          .order("id")
          .range(from, to),
      )
    : [];
  const c = settings.baseCurrency;
  const total = order.total_minor ?? 0;
  const onRoom = order.state === "on_room";
  const paid = payments.reduce((sum, p) => sum + p.counts_minor, 0);
  const pdf = await renderGuestBillPdf({
    org: await letterhead(),
    timezone: settings.timezone,
    number: order.number,
    guest: order.place,
    stay: onRoom ? `Restaurant, on the bill of room ${order.room_number}` : "Restaurant",
    lines: lines.map((l) => ({
      day: shortDay(order.day),
      what: `${l.count} x ${l.name}`,
      amount: toMoney(l.price_minor * l.count, c),
    })),
    discount: null,
    total: toMoney(total, c),
    tax: null,
    payments: payments.map((p) => ({
      day: shortDay(p.day),
      how:
        p.kind === "payment"
          ? methodName(p.method)
          : `Given back, ${methodName(p.method).toLowerCase()}`,
      receipt: p.receipt,
      amount: toMoney(p.amount_minor, p.currency),
      counts: toMoney(p.counts_minor, c),
    })),
    paid: toMoney(paid, c),
    balance: toMoney(onRoom ? total : (order.open_minor ?? 0), c),
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `Bill-${order.number}.pdf`);
}
