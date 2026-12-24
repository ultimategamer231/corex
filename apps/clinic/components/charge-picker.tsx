"use client";

import { money } from "@corex/product/format";
import { useState } from "react";
import type { OpenCharges } from "@/lib/charges";

/** What goes on this bill, with the total of what is ticked. */
export function ChargePicker({ items, currency }: Pick<OpenCharges, "items" | "currency">) {
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const total = items.reduce((sum, i) => sum + (off.has(i.id) ? 0 : i.amount), 0);
  return (
    <>
      <fieldset>
        <legend className="mb-2 font-semibold">On this bill</legend>
        <ul className="flex flex-col divide-y divide-border">
          {items.map((item) => (
            <li key={item.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2">
                <input
                  type="checkbox"
                  name="charge_ids"
                  value={item.id}
                  checked={!off.has(item.id)}
                  onChange={() => {
                    const next = new Set(off);
                    if (!next.delete(item.id)) next.add(item.id);
                    setOff(next);
                  }}
                  className="size-5 shrink-0 accent-primary"
                />
                <span className="min-w-0 flex-1">
                  {item.description}
                  {item.quantity > 1 ? (
                    <span className="block text-sm text-muted">
                      {item.quantity} times {money(item.unit, currency)}
                    </span>
                  ) : null}
                </span>
                <span className="font-semibold tabular-nums">{money(item.amount, currency)}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <p
        aria-live="polite"
        className="flex justify-between border-t border-border-strong pt-3 font-bold"
      >
        <span>Total</span>
        <span className="tabular-nums">{money(total, currency)}</span>
      </p>
    </>
  );
}
