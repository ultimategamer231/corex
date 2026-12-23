import type { PriceRow } from "@/content/pricing";

/** Other ways to pay and extras of the systems that have them, under a price table. */
export function PriceExtras({ rows }: { rows: PriceRow[] }) {
  return rows.map((row) =>
    row.more ? (
      <section key={row.id} aria-labelledby={`more-${row.id}`} className="flex flex-col gap-3">
        <h3 id={`more-${row.id}`} className="text-[19px] font-bold">
          {row.more.title}
        </h3>
        <dl className="flex flex-col divide-y divide-border-subtle rounded-2xl border border-border px-5">
          {row.more.items.map((item) => (
            <div
              key={item.name}
              className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4"
            >
              <dt className="text-[15px]">{item.name}</dt>
              <dd className="font-display font-bold">{item.price}</dd>
            </div>
          ))}
        </dl>
      </section>
    ) : null,
  );
}
