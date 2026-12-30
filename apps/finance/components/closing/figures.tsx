import type { Figures } from "@/lib/closing";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.closing;

/** The five figures of a month everybody asks for. */
export function MonthFigures({ figures: f, show }: { figures: Figures; show: Show }) {
  const profit = f.earned - f.spent;
  const rows: [label: string, minor: number][] = [
    [W.earned, f.earned],
    [W.spent, f.spent],
    [profit < 0 ? W.loss : W.profit, profit],
    [W.assets, f.assets],
    [W.customers, f.customers],
    [W.suppliers, f.suppliers],
  ];
  return (
    <dl className="divide-y divide-border">
      {rows.map(([label, minor]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-4 py-2.5">
          <dt className="text-ink-soft">{label}</dt>
          <dd className="font-semibold whitespace-nowrap">{show.money(minor, f.currency)}</dd>
        </div>
      ))}
    </dl>
  );
}
