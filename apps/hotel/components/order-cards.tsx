import type { Currency } from "@corex/core/money";
import { money } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import Link from "next/link";

export type OrderCard = {
  id: string;
  number: string;
  place: string;
  what: string | null;
  time: string;
  total: number;
  open: number;
  /** "Room 107", "Paid"; null while it is open. */
  end: string | null;
};

/** Bills of the restaurant, one card for each table. */
export function OrderCards({
  label,
  orders,
  currency,
}: {
  label: string;
  orders: readonly OrderCard[];
  currency: Currency;
}) {
  return (
    <ul aria-label={label} className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {orders.map((o) => (
        <li key={o.id}>
          <Link
            href={`/orders/${o.id}`}
            className="flex h-full flex-col gap-1.5 rounded-xl border border-border-strong/40 bg-background p-4 hover:border-primary"
          >
            <span className="flex items-start justify-between gap-3">
              <span className="font-display text-lg leading-tight font-bold wrap-anywhere">
                {o.place}
              </span>
              <span className="font-display text-lg leading-tight font-bold tabular-nums">
                {money(o.open > 0 ? o.open : o.total, currency)}
              </span>
            </span>
            <span className="line-clamp-2 text-[15px] text-ink-soft">{o.what}</span>
            <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1 text-sm text-muted">
              {o.number}, {o.time}
              {o.end ? (
                <Badge>{o.end}</Badge>
              ) : o.open < o.total ? (
                <Badge variant="warning">A part is paid</Badge>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
