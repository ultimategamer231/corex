import { money } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { FileText, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Back } from "@/components/bits";
import { OrderForm, RestForm } from "@/components/order-form";
import { Cell, Head, HotelTable, Total } from "@/components/table";
import { clockTime } from "@/lib/board";
import { requireFeature } from "@/lib/feature-state";
import { methodName, rateWords } from "@/lib/money";
import { getOrderForm, getOrderLines } from "@/lib/order-data";
import { getSettings } from "@/lib/org";
import { BAR, DESK, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { payOrder, settleOrder, takeItemBack } from "../actions";

export const metadata: Metadata = { title: "Restaurant bill" };

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  const { supabase, member } = await requireRoles([...OFFICE, ...BAR]);
  await requireFeature("restaurant");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [order, { lines, added }, form, { timezone }] = await Promise.all([
    supabase.from("order_list").select("*").eq("id", id).maybeSingle().then(rows),
    getOrderLines(id),
    getOrderForm(),
    getSettings(),
  ]);
  if (!order) notFound();
  const { bill_id } = order;
  const payments = bill_id
    ? await selectAll((from, to) =>
        supabase
          .from("bill_payments")
          .select(
            "id, receipt, kind, method, currency, amount_minor, counts_minor, lrd_per_usd, state, taken_at",
          )
          .eq("bill_id", bill_id)
          .order("taken_at")
          .order("id")
          .range(from, to),
      )
    : [];
  const news = (await searchParams).new;
  const c = form.currency;
  const left = order.open_minor ?? 0;
  const isOpen = order.state === "open";
  const last = payments.at(-1);
  return (
    <>
      <Back href="/orders">Restaurant bills</Back>
      <PageHeader
        title={order.place}
        description={`Bill ${order.number}, since ${clockTime(order.opened_at, timezone)}`}
        actions={
          <>
            <a
              href={`/orders/${id}/pdf`}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "secondary" })}
            >
              <FileText aria-hidden="true" />
              Print the bill
            </a>
            <Link
              href="/orders/new"
              className={buttonVariants({
                variant: isOpen || left > 0 ? "secondary" : "accent",
              })}
            >
              <Plus aria-hidden="true" />
              New bill
            </Link>
          </>
        }
      />
      {news === "pay" && last ? (
        <Alert tone="success" className="mb-6 w-full">
          {money(last.amount_minor, last.currency)}{" "}
          {last.state === "to_check"
            ? "written down. The front desk looks for it in the account."
            : "received."}
          {left > 0 ? ` ${money(left, c)} are still to pay.` : ""}
        </Alert>
      ) : news === "room" && order.room_number ? (
        <Alert tone="success" className="mb-6 w-full">
          It is on the bill of room {order.room_number}.
        </Alert>
      ) : news === "open" && isOpen ? (
        <Alert tone="success" className="mb-6 w-full">
          Saved. The bill stays open.
        </Alert>
      ) : null}
      {isOpen ? (
        <OrderForm
          // Empty again after saving. Taking a line off leaves what was typed.
          key={added}
          action={settleOrder}
          {...form}
          order={{ id, place: order.place, lines }}
          takeBack={takeItemBack}
          mayLook={memberHas(member, DESK)}
        />
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
          <Panel
            id="lines"
            title="On the bill"
            caption={
              left > 0
                ? "Not all is paid"
                : order.state === "on_room"
                  ? `On room ${order.room_number}`
                  : order.state === "cancelled"
                    ? "Cancelled"
                    : "Paid"
            }
          >
            {lines.length === 0 ? (
              <p className="text-[15px] text-ink-soft">Everything was taken off this bill.</p>
            ) : (
              <HotelTable label="On the bill" bare>
                <Head columns={["What", { label: "Amount", right: true }]} />
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.id}>
                      <Cell>
                        <span className="font-semibold">{l.name}</span>
                        <span className="block text-sm text-ink-soft">
                          {l.count} at {money(l.price_minor, c)}
                        </span>
                      </Cell>
                      <Cell right className="font-semibold">
                        {money(l.price_minor * l.count, c)}
                      </Cell>
                    </tr>
                  ))}
                  {payments.map((p) => (
                    <tr
                      key={p.id}
                      className={p.state === "not_found" ? "text-ink-soft" : undefined}
                    >
                      <Cell>
                        <span className="font-semibold">
                          {p.kind === "payment" ? "Paid, " : "Given back, "}
                          {methodName(p.method).toLowerCase()}
                        </span>{" "}
                        {p.state === "to_check" ? <Badge variant="warning">To check</Badge> : null}
                        {p.state === "not_found" ? <Badge variant="danger">Not found</Badge> : null}
                        <span className="block text-sm text-ink-soft">
                          Receipt {p.receipt}
                          {p.lrd_per_usd
                            ? `, ${money(p.amount_minor, p.currency)}, ${rateWords(p.lrd_per_usd)}`
                            : ""}
                        </span>
                      </Cell>
                      <Cell right>{money(-p.counts_minor, c)}</Cell>
                    </tr>
                  ))}
                </tbody>
                <Total cells={["Left to pay", money(Math.max(0, left), c)]} />
              </HotelTable>
            )}
          </Panel>
          {left > 0 ? (
            <Panel id="rest" title="Take the rest">
              <RestForm
                action={payOrder}
                order={id}
                due={left}
                currency={c}
                rate={form.rate}
                mayLook={memberHas(member, DESK)}
              />
            </Panel>
          ) : null}
        </div>
      )}
    </>
  );
}
