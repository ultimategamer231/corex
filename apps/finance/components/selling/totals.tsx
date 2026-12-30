import type { Priced } from "@corex/core/pricing";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.selling;

/** What a document comes to, while somebody types it. */
export function Totals({
  priced,
  currency,
  included,
  show,
}: {
  priced: Priced;
  currency: string;
  included: boolean;
  show: Show;
}) {
  const money = (minor: number) => show.money(minor, currency);
  const taxes = priced.taxes.map((t) => {
    const name = W.taxOf(t.name, show.figure(t.percent));
    return { label: included ? W.included(name) : name, value: money(t.tax) };
  });
  const rows = included
    ? taxes
    : taxes.length > 0
      ? [{ label: W.beforeTax, value: money(priced.net) }, ...taxes]
      : [];
  return (
    <div role="status">
      <dl className="grid gap-2 tabular-nums">
        {rows.map((r) => (
          <div key={r.label} className="flex justify-between gap-4 text-ink-soft">
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 border-t border-border-strong pt-2.5 first:border-t-0 first:pt-0">
          <dt className="font-semibold">{W.total}</dt>
          <dd className="font-display text-[26px] leading-tight font-bold">
            {money(priced.total)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
