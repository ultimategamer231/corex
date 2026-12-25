"use client";

import { money } from "@corex/product/format";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Plus, Printer, ReceiptText } from "lucide-react";
import Link from "next/link";
import { Back } from "@/components/bits";
import { OrderCards } from "@/components/order-cards";
import { OrderForm } from "@/components/order-form";
import { Cell, Head, HotelTable, Total } from "@/components/table";
import { clockTime } from "@/lib/board";
import { shortDay } from "@/lib/days";
import { rateWords } from "@/lib/money";
import { type BarOrder, ordersNow, signingNow, slipCode } from "@/lib/offline/bar";
import type { BarPart } from "@/lib/offline/types";
import { orderSchema, toAsk, totalOf } from "@/lib/orders";
import { type NewWork, Refused, useOfflineDevice, useWorkForm } from "./context";
import { NeedsInternet } from "./parts";
import { Points, WaitingToSend } from "./side";

/** The restaurant part of the copy; the pages are only opened when there is one. */
function useBar() {
  const { file, work, desk } = useOfflineDevice();
  const { bar } = file.copy;
  if (!bar) throw new Error("This page is only for the restaurant");
  return {
    bar,
    timezone: file.copy.timezone,
    org: file.me.org,
    orders: ordersNow(bar, work),
    rooms: signingNow(bar, desk?.stays),
  };
}

function useSettle(bar: BarPart) {
  const { work, desk, go } = useOfflineDevice();
  return useWorkForm(
    orderSchema,
    (d, now): NewWork[] => {
      const before = ordersNow(bar, work).find((o) => o.id === d.id);
      if (before?.end) throw new Refused("This bill is finished already.");
      const known = new Set(before?.lines.map((l) => l.id));
      const items = d.items.filter((i) => !known.has(i.id));
      const due =
        totalOf(before?.lines ?? []) + items.reduce((sum, i) => sum + i.told * i.count, 0);
      if (due === 0) throw new Refused("Press what the guests want on the menu.");
      if (d.how === "room" && !signingNow(bar, (now ?? desk)?.stays).some((r) => r.stay === d.stay))
        throw new Refused("This guest is not in the room any more.", "stay");
      if (d.how === "pay") {
        const ask = toAsk(due, bar.currency, d.currency, bar.rate);
        if (ask === null) throw new Refused("There is no rate of the day on this device.");
        if (d.amount !== ask)
          throw new Refused(
            `Without internet the whole bill is paid at once: ${money(ask, d.currency)}.`,
            "amount",
          );
      }
      return [
        {
          kind: "order",
          data: {
            order: d.id,
            place: before?.place ?? d.place,
            items,
            pay:
              d.how === "pay" && d.amount
                ? {
                    id: d.payment,
                    currency: d.currency,
                    amount: d.amount,
                    rate: d.currency === bar.currency ? null : bar.rate,
                  }
                : null,
            stay: d.how === "room" ? d.stay : null,
          },
        },
      ];
    },
    (made) => {
      const order = made.find((w) => w.kind === "order")?.data;
      if (order) go(order.pay || order.stay ? `/orders/${order.order}` : "/orders?saved=order");
    },
  );
}

export function OfflineNewOrder() {
  const { bar, rooms } = useBar();
  return (
    <>
      <PageHeader title="New bill" description="Press what the guests want, then how it is paid" />
      <OrderForm
        action={useSettle(bar)}
        offline
        menu={bar.menu}
        rooms={rooms}
        currency={bar.currency}
        rate={bar.rate}
      />
    </>
  );
}

export function OfflineOrders() {
  const { bar, orders, timezone } = useBar();
  const open = orders.filter((o) => !o.end);
  const done = orders.filter((o) => o.end);
  const card = (o: BarOrder) => ({
    id: o.id,
    number: o.number ?? slipCode(o.id),
    place: o.place,
    what: o.lines.map((l) => `${l.count} x ${l.name}`).join(", "),
    time: clockTime(o.at, timezone),
    total: totalOf(o.lines),
    open: o.end ? 0 : totalOf(o.lines),
    end: o.end
      ? o.end.stay
        ? `Room ${bar.signing.find((r) => r.stay === o.end?.stay)?.room ?? ""}`
        : "Paid"
      : null,
  });
  return (
    <>
      <PageHeader
        title="Restaurant bills"
        description={open.length === 0 ? "Everything is paid" : `${open.length} not paid yet`}
        actions={
          <Link href="/orders/new" className={buttonVariants({ variant: "accent" })}>
            <Plus aria-hidden="true" />
            New bill
          </Link>
        }
      />
      <div className="flex flex-col gap-6">
        {open.length === 0 ? (
          <EmptyState
            icon={<ReceiptText />}
            title="No open bills"
            description="A bill that is paid later stays here until the guests pay."
          />
        ) : (
          <OrderCards label="Open" orders={open.map(card)} currency={bar.currency} />
        )}
        {done.length > 0 ? (
          <Panel id="done" title="Finished without internet">
            <OrderCards label="Finished" orders={done.map(card)} currency={bar.currency} />
          </Panel>
        ) : null}
        <WaitingToSend />
        <div className="grid items-start gap-6 md:grid-cols-2">
          <Panel id="works" title="Works without internet">
            <Points
              works
              list={[
                "New bills, and more on an open bill",
                "Cash for the whole bill, with a paper",
                "On a room, for guests who may sign",
              ]}
            />
          </Panel>
          <Panel id="waits" title="Waits for the internet">
            <Points
              works={false}
              list={["Mobile money and bank", "Taking something off a bill", "Changing the menu"]}
            />
          </Panel>
        </div>
      </div>
    </>
  );
}

export function OfflineOrder({ id }: { id: string }) {
  const { bar, orders, rooms, timezone, org } = useBar();
  const settle = useSettle(bar);
  const order = orders.find((o) => o.id === id);
  if (!order) return <NeedsInternet home="/orders/new" />;
  const c = bar.currency;
  const total = totalOf(order.lines);
  if (!order.end)
    return (
      <>
        <Back href="/orders">Restaurant bills</Back>
        <PageHeader title={order.place} description={`Bill ${order.number ?? slipCode(id)}`} />
        <OrderForm
          action={settle}
          offline
          menu={bar.menu}
          rooms={rooms}
          currency={c}
          rate={bar.rate}
          order={{ id, place: order.place, lines: order.lines }}
        />
      </>
    );
  const { pay, stay } = order.end;
  const signed = bar.signing.find((r) => r.stay === stay);
  return (
    <div className="mx-auto max-w-lg">
      <div className="print:hidden">
        <Back href="/orders">Restaurant bills</Back>
      </div>
      <PageHeader title={order.place} description={org} />
      <div className="flex flex-col gap-6">
        <Panel
          id="paper"
          title={`Bill ${order.number ?? slipCode(id)}`}
          caption={`${shortDay(order.at.slice(0, 10))}, ${clockTime(order.at, timezone)}`}
        >
          <HotelTable label="Bill" bare>
            <Head columns={["What", { label: "Amount", right: true }]} />
            <tbody>
              {order.lines.map((l) => (
                <tr key={l.id}>
                  <Cell>
                    {l.count > 1 ? `${l.count} x ` : ""}
                    {l.name}
                  </Cell>
                  <Cell right>{money(totalOf([l]), c)}</Cell>
                </tr>
              ))}
              <tr>
                <Cell className="font-semibold">
                  {pay
                    ? pay.currency === c || !pay.rate
                      ? "Paid in cash"
                      : `Paid in cash, ${rateWords(pay.rate)}`
                    : `On the bill of room ${signed?.room ?? ""}`}
                </Cell>
                <Cell right className="font-semibold">
                  {pay ? money(pay.amount, pay.currency) : ""}
                </Cell>
              </tr>
            </tbody>
            <Total cells={["Total", money(total, c)]} />
          </HotelTable>
        </Panel>
        <p className="text-sm text-ink-soft">
          {pay
            ? "Written without internet. The system gives the receipt its number when the connection is back."
            : "Written without internet. It is on the bill of the room when the connection is back."}
        </p>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Link href="/orders/new" className={buttonVariants({ variant: "accent" })}>
            <Plus aria-hidden="true" />
            New bill
          </Link>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            Print
          </Button>
        </div>
      </div>
    </div>
  );
}
