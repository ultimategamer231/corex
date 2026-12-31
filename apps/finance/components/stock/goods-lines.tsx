"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { type Choice, options } from "@/components/money/options";
import { PAGE_ROWS } from "@/lib/pages";
import { words } from "@/words";

const W = words.stock.changes;
export type GoodsLine = { key: number; item: string; quantity: string; price: string };

/** Which goods and how many, ten lines at a time; and what they cost, where that is asked. */
export function GoodsLines({
  lines,
  onChange,
  goods,
  price,
}: {
  lines: GoodsLine[];
  onChange: (lines: GoodsLine[]) => void;
  goods: Choice[];
  price: { label: string; of: (n: number) => string } | null;
}) {
  const [next, setNext] = useState(lines.length);
  const { first, ...pages } = useLocalPages(lines.length);
  const put = (key: number, change: Partial<GoodsLine>) =>
    onChange(lines.map((l) => (l.key === key ? { ...l, ...change } : l)));
  const grid = price
    ? "sm:grid-cols-[minmax(0,1fr)_7rem_9rem_2.75rem]"
    : "sm:grid-cols-[minmax(0,1fr)_7rem_2.75rem]";
  const small = "text-sm font-medium sm:hidden";
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-2 font-display text-[17px] font-bold">{W.goods}</legend>
      <div
        aria-hidden="true"
        className={cn(
          "grid gap-2 border-b border-border-strong pb-2 text-[13px] font-semibold text-muted max-sm:hidden",
          grid,
        )}
      >
        <span>{W.item}</span>
        <span className="text-right">{W.quantity}</span>
        {price ? <span className="text-right">{price.label}</span> : null}
        <span />
      </div>
      <ul className="divide-y divide-border">
        {lines.slice(first, first + PAGE_ROWS).map((l, i) => {
          const n = first + i + 1;
          return (
            <li
              key={l.key}
              className={cn("grid grid-cols-[1fr_1fr_2.75rem] items-end gap-2 py-2.5", grid)}
            >
              <div className="max-sm:col-span-3">
                <span aria-hidden="true" className={small}>
                  {W.item}
                </span>
                <Select
                  aria-label={W.itemOf(n)}
                  value={l.item}
                  onChange={(e) => put(l.key, { item: e.target.value })}
                >
                  <option value="">{W.choose}</option>
                  {options(goods)}
                </Select>
              </div>
              <div className={cn(!price && "max-sm:col-span-2")}>
                <span aria-hidden="true" className={small}>
                  {W.quantity}
                </span>
                <Input
                  aria-label={W.quantityOf(n)}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={16}
                  value={l.quantity}
                  onChange={(e) => put(l.key, { quantity: e.target.value })}
                  className="text-right tabular-nums"
                />
              </div>
              {price ? (
                <div>
                  <span aria-hidden="true" className={small}>
                    {price.label}
                  </span>
                  <Input
                    aria-label={price.of(n)}
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={30}
                    value={l.price}
                    onChange={(e) => put(l.key, { price: e.target.value })}
                    className="text-right tabular-nums"
                  />
                </div>
              ) : null}
              <button
                type="button"
                aria-label={W.remove(n)}
                onClick={() => onChange(lines.filter((x) => x.key !== l.key))}
                className="grid size-11 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-ink"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-1">
        <button
          type="button"
          onClick={() => {
            onChange([...lines, { key: next, item: "", quantity: "", price: "" }]);
            setNext(next + 1);
            pages.setPage(Math.ceil((lines.length + 1) / PAGE_ROWS));
          }}
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline"
        >
          <Plus className="size-[18px]" aria-hidden="true" />
          {W.line}
        </button>
        <LocalPages label={W.goods} {...pages} />
      </div>
    </fieldset>
  );
}
