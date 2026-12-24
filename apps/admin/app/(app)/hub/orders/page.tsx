import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { formatPhone } from "@corex/core/phone";
import { ShoppingBag } from "lucide-react";
import type { Metadata } from "next";
import { refundOrder, saveBuyer } from "@/app/(app)/hub/actions";
import { FormField } from "@/components/action-form";
import { ConfirmAction } from "@/components/confirm-action";
import { FormDialog } from "@/components/form-dialog";
import { HubHeader, HubStat } from "@/components/hub/hub-header";
import { NewLink, NewOrder } from "@/components/hub/order-dialogs";
import { formatDay, todayIso } from "@/lib/format";
import { centsInput, hubAmount, linkText, PAID_WITH } from "@/lib/hub";
import { type HubOrderRow, hubOrders, hubTools, sumTotals } from "@/lib/hub-data";
import { getAdminSession } from "@/lib/session";

export const metadata: Metadata = { title: "Orders | Business Hub" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function OrderCard({ order }: { order: HubOrderRow }) {
  const refunded = order.status === "refunded";
  const link = linkText(order.hub_links);
  const version = order.hub_links?.hub_files.version;
  const behind = !refunded && order.hub_links?.hub_files.is_current === false;
  const paidWith = PAID_WITH[order.paid_with as keyof typeof PAID_WITH];
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4 lg:flex-row lg:items-center lg:gap-6">
      <div className="flex min-w-0 flex-col gap-0.5 lg:w-64 lg:shrink-0">
        <span className="font-semibold break-words text-ink">
          {order.buyer_name ?? "Buyer removed after two years"}
        </span>
        {order.buyer_phone ? (
          <span className="text-sm text-muted">{formatPhone(order.buyer_phone)}</span>
        ) : null}
        <span className="text-sm text-muted">
          {order.number}, {formatDay(order.paid_on)}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-[15px] text-ink-soft">
        <span className="font-semibold text-ink">
          {order.hub_tools.title}, {hubAmount(order.price_cents)}
        </span>
        <span className="text-sm break-words">
          {paidWith}, {order.reference}
        </span>
        {refunded ? (
          <span className="text-sm break-words">Refunded: {order.refund_reason}</span>
        ) : (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={link.works ? "brand" : "neutral"}>
              {link.works && order.hub_links
                ? `Works until ${formatDay(order.hub_links.expires_at)}`
                : link.text}
            </Badge>
            {link.works ? link.text : null}
            {behind ? <Badge variant="warning">Has version {version}</Badge> : null}
          </span>
        )}
      </div>
      {refunded ? (
        <Badge variant="danger" className="self-start lg:self-center">
          Refunded
        </Badge>
      ) : (
        <div className="flex flex-wrap gap-2">
          {order.buyer_name && order.buyer_phone ? (
            <>
              <NewLink orderId={order.id} orderNumber={order.number} />
              <FormDialog
                action={saveBuyer}
                triggerLabel="Buyer"
                triggerName={`Correct the buyer of ${order.number}`}
                title="Correct the buyer"
                description="The amount and the payment reference cannot be changed."
              >
                <input type="hidden" name="orderId" value={order.id} />
                <FormField name="buyerName" label="Buyer's name" required>
                  <Input defaultValue={order.buyer_name} maxLength={100} autoComplete="off" />
                </FormField>
                <FormField name="buyerPhone" label="WhatsApp number" required>
                  <Input type="tel" defaultValue={order.buyer_phone} autoComplete="off" />
                </FormField>
              </FormDialog>
            </>
          ) : null}
          <ConfirmAction
            action={refundOrder}
            fields={{ orderId: order.id }}
            triggerLabel="Refunded"
            triggerName={`Mark ${order.number} as refunded`}
            title={`Mark ${order.number} as refunded?`}
            description="The download link stops at once and cannot be started again. This only records the refund: you send the money back yourself."
            confirmLabel="Mark as refunded"
            reasonLabel="Reason"
          />
        </div>
      )}
    </li>
  );
}

export default async function HubOrdersPage({ searchParams }: Props) {
  const params = await searchParams;
  const page = pageFrom(params.page);
  const q = (Array.isArray(params.q) ? params.q[0] : params.q)?.trim().slice(0, 60) || undefined;
  const { supabase } = await getAdminSession();
  const [tools, { orders, total }] = await Promise.all([
    hubTools(supabase),
    hubOrders(supabase, page, q),
  ]);
  const sum = sumTotals(tools);
  const sellable = tools
    .filter((tool) => tool.wasPublished && tool.priceCents > 0 && tool.version !== null)
    .map((tool) => ({ id: tool.id, title: tool.title, price: centsInput(tool.priceCents) }));
  const href = (p: number) =>
    `/hub/orders?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) }).toString()}`;

  return (
    <div className="flex flex-col gap-6">
      <HubHeader
        description="Orders for paid files. Check your account for the money before you make one."
        action={sellable.length > 0 ? <NewOrder tools={sellable} today={todayIso()} /> : null}
      />
      <div className="flex flex-col gap-2">
        <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <HubStat label="Orders" value={sum.orders.toLocaleString("en-US")} />
          <HubStat label="Received" value={hubAmount(sum.receivedCents)} />
          <HubStat label="Received, last 30 days" value={hubAmount(sum.received30Cents)} />
          <HubStat label="Refunded" value={hubAmount(sum.refundedCents)} />
        </dl>
        <p className="text-sm text-muted">
          These amounts are not in Billing or in the Money report. &quot;Received&quot; leaves out
          refunds.
        </p>
      </div>
      {sum.orders > 0 ? (
        <form
          method="get"
          aria-label="Search orders"
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="flex flex-col gap-1.5 sm:w-96">
            <Label htmlFor="q">Search orders</Label>
            <Input
              id="q"
              name="q"
              type="search"
              defaultValue={q ?? ""}
              placeholder="Name, number, order or reference"
            />
          </div>
          <button type="submit" className={buttonVariants({ variant: "primary" })}>
            Search
          </button>
        </form>
      ) : null}
      {orders.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag />}
          title={sum.orders === 0 ? "No orders yet" : "No orders match"}
          description={
            sum.orders > 0
              ? "Try another search."
              : sellable.length > 0
                ? "When someone has paid for a file, make an order here and send them their link."
                : "Publish a tool with a price first. Then you can make orders for it here."
          }
        />
      ) : (
        <ul aria-label="Orders" className="flex flex-col gap-3">
          {orders.map((order) => (
            <OrderCard key={order.id} order={order} />
          ))}
        </ul>
      )}
      {total > PAGE_SIZE ? <Pagination page={page} total={total} hrefFor={href} /> : null}
    </div>
  );
}
