import { Table, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { type Figure, taxSum } from "@/lib/taxes";
import { words } from "@/words";

const W = words.taxes;

/** What a return is made of: the tax that was collected and the tax that was paid. */
export async function TaxFigures({
  figures,
  currency,
  brought = 0,
}: {
  figures: readonly Figure[];
  currency: string;
  /** Left over from returns before, taken off this one. */
  brought?: number;
}) {
  const show = await getShow();
  const amount = (minor: number) => show.amount(minor, currency);
  const costs = figures.some((f) => f.cost !== 0);
  const collected = taxSum(figures, "sold");
  const paid = taxSum(figures, "bought");
  const result = collected - paid - brought;
  const nameOf = (f: Figure) =>
    f.name
      ? words.selling.taxOf(f.name, show.figure(f.percent ?? 0))
      : f.source === "other"
        ? W.byHand
        : W.untaxed;
  const side = (key: "sold" | "bought", title: string, none: string) => {
    const lines = figures.filter((f) => f.side === key);
    return (
      <tbody>
        <tr>
          <th
            scope="colgroup"
            colSpan={costs ? 4 : 3}
            className="border-b border-border bg-surface px-4 py-2 text-left text-[13px] font-semibold text-ink-soft sm:px-6"
          >
            {title}
          </th>
        </tr>
        {lines.map((f, i) => (
          <tr key={i}>
            <Td>
              {nameOf(f)}
              <span className="block text-sm text-muted @xl:hidden">
                {`${W.net}: ${amount(f.net)}`}
              </span>
            </Td>
            <Td numeric className="@max-xl:hidden">
              {amount(f.net)}
            </Td>
            {costs ? <Td numeric>{f.cost ? amount(f.cost) : ""}</Td> : null}
            <Td numeric>{amount(f.tax)}</Td>
          </tr>
        ))}
        {lines.length === 0 ? (
          <tr>
            <Td colSpan={costs ? 4 : 3} className="text-muted">
              {none}
            </Td>
          </tr>
        ) : null}
      </tbody>
    );
  };
  const sums: [string, string][] = [
    [W.collected, amount(collected)],
    [W.paid, amount(-paid)],
    ...(brought ? [[W.brought, amount(-brought)] as [string, string]] : []),
  ];
  return (
    <div className="@container">
      <Table>
        <thead>
          <tr>
            <Th>{W.tax}</Th>
            <Th numeric className="@max-xl:hidden">
              {W.net}
            </Th>
            {costs ? <Th numeric>{W.notBack}</Th> : null}
            <Th numeric>{`${W.amount} (${currency})`}</Th>
          </tr>
        </thead>
        {side("sold", W.sold, W.soldNone)}
        {side("bought", W.bought, W.boughtNone)}
      </Table>
      <div className="border-t border-border-strong">
        <dl className="grid gap-2 px-4 py-4 tabular-nums sm:ml-auto sm:max-w-md sm:px-6">
          {sums.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 text-ink-soft">
              <dt>{label}</dt>
              <dd className="whitespace-nowrap">{value}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-4 border-t border-border-strong pt-2.5">
            <dt className="font-semibold">{result > 0 ? W.toPay : result < 0 ? W.over : W.even}</dt>
            <dd className="font-display text-[26px] leading-tight font-bold whitespace-nowrap">
              {show.money(Math.abs(result), currency)}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
