import type { Currency } from "@corex/core/money";
import { money } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Plus, ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { Lines } from "@/components/bits";
import { type OrderCard, OrderCards } from "@/components/order-cards";
import { Pills } from "@/components/pills";
import { clockTime } from "@/lib/board";
import { requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { BAR, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { staffNames } from "@/lib/staff";

export const metadata: Metadata = { title: "Restaurant bills" };

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const { supabase, member } = await requireRoles([...OFFICE, ...BAR]);
  await requireFeature("restaurant");
  const done = (await searchParams).show === "done";
  const office = memberHas(member, OFFICE);
  const yesterday = new Date(new Date().getTime() - 86_400_000).toISOString();
  const [{ timezone, baseCurrency }, open, settled, back, nameOf] = await Promise.all([
    getSettings(),
    selectAll((from, to) =>
      supabase
        .from("order_list")
        .select("*")
        .gt("open_minor", 0)
        .order("opened_at")
        .order("id")
        .range(from, to),
    ),
    done
      ? selectAll((from, to) =>
          supabase
            .from("order_list")
            .select("*")
            .gte("settled_at", yesterday)
            .lte("open_minor", 0)
            .order("settled_at", { ascending: false })
            .order("id")
            .range(from, to),
        )
      : [],
    office && done
      ? supabase
          .from("order_items")
          .select(
            "id, name, price_minor, count, reason, added_at, added_by, orders (place, number)",
          )
          .not("reverses_id", "is", null)
          .gte("added_at", yesterday)
          .order("added_at", { ascending: false })
          .limit(100)
          .then(rows)
      : [],
    office ? staffNames(supabase) : null,
  ]);
  const cards = (done ? settled : open).map((o): OrderCard => ({
    id: o.id,
    number: o.number,
    place: o.place,
    what: o.what,
    time: clockTime(o.settled_at && done ? o.settled_at : o.opened_at, timezone),
    total: o.total_minor ?? 0,
    open: o.open_minor ?? 0,
    end: !done
      ? null
      : o.state === "on_room"
        ? `Room ${o.room_number}`
        : o.state === "cancelled"
          ? "Cancelled"
          : "Paid",
  }));
  return (
    <>
      <AutoRefresh />
      <PageHeader
        title="Restaurant bills"
        description={
          open.length === 0
            ? "Everything is paid"
            : `${open.length} ${open.length === 1 ? "table has" : "tables have"} to pay`
        }
        actions={
          <Link href="/orders/new" className={buttonVariants({ variant: "accent" })}>
            <Plus aria-hidden="true" />
            New bill
          </Link>
        }
      />
      <div className="mb-5">
        <Pills
          label="Show"
          items={[
            { href: "/orders", label: "Open", count: open.length, active: !done },
            { href: "/orders?show=done", label: "Done in the last 24 hours", active: done },
          ]}
        />
      </div>
      <div className="flex flex-col gap-6">
        {cards.length === 0 ? (
          <EmptyState
            icon={<ReceiptText />}
            title={done ? "Nothing yet" : "No open bills"}
            description="A bill that is paid later stays here until the guests pay."
          />
        ) : (
          <OrderCards
            label={done ? "Done" : "Open"}
            orders={cards}
            currency={baseCurrency as Currency}
          />
        )}
        {back.length > 0 && nameOf ? (
          <Panel id="back" title="Taken off a bill" caption="In the last 24 hours, before paying">
            <Lines>
              {back.map((l) => (
                <li key={l.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {-l.count} x {l.name}
                    </p>
                    <p className="text-[15px] wrap-anywhere">{l.reason}</p>
                    <p className="text-sm text-muted">
                      {l.orders.place}, {l.orders.number}. {nameOf(l.added_by)} at{" "}
                      {clockTime(l.added_at, timezone)}
                    </p>
                  </div>
                  <p className="font-semibold tabular-nums">
                    {money(l.price_minor * -l.count, baseCurrency)}
                  </p>
                </li>
              ))}
            </Lines>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
