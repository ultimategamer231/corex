"use client";

import type { Priced } from "@corex/core/pricing";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { ChevronDown, Plus, X } from "lucide-react";
import type * as React from "react";
import { useId, useState } from "react";
import { CARD } from "@/components/card";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { type Choice, options } from "@/components/money/options";
import { forInput } from "@/lib/amounts";
import { PAGE_ROWS } from "@/lib/pages";
import type { TypedLine } from "@/lib/sale-schema";
import type { Item } from "@/lib/selling";
import type { Show } from "@/lib/show";
import { rateOn, type Tax } from "@/lib/tax-rates";
import { words } from "@/words";

const W = words.selling;
export type Line = TypedLine & { key: number };
const ICON =
  "grid size-11 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-ink";

/** What is sold, ten lines at a time. Choosing something from the list fills in its price. */
export function SaleLines({
  lines,
  onChange,
  priced,
  items,
  taxes,
  date,
  categories,
  currency,
  country,
  show,
}: {
  lines: Line[];
  onChange: (lines: Line[]) => void;
  priced: Priced;
  items: Item[];
  taxes: Tax[];
  date: string;
  categories: Choice[];
  currency: string;
  country: string;
  show: Show;
}) {
  const list = useId();
  const [made, setMade] = useState(lines.length);
  const [opened, setOpened] = useState<number[]>([]);
  const { first, ...at } = useLocalPages(lines.length);
  const withTax = taxes.length > 0;
  const put = (key: number, change: Partial<Line>) =>
    onChange(lines.map((l) => (l.key === key ? { ...l, ...change } : l)));

  function describe(line: Line, text: string) {
    const item = items.find((i) => i.name === text || (i.code !== null && i.code === text));
    if (!item) return put(line.key, { description: text, item: null });
    put(line.key, {
      item: item.id,
      description: item.name,
      note: item.note ?? "",
      tax: item.tax_id,
      account: item.account_id,
      // Its price counts only in its own currency.
      ...(item.currency === currency
        ? { price: forInput(Number(item.price_minor), currency, country) }
        : {}),
    });
  }
  function add() {
    onChange([
      ...lines,
      {
        key: made,
        item: null,
        description: "",
        quantity: "1",
        price: "",
        discount: "",
        // Most lines of one invoice have the same tax.
        tax: lines.at(-1)?.tax ?? null,
        account: null,
        note: "",
      },
    ]);
    setMade(made + 1);
    at.setPage(Math.ceil((lines.length + 1) / PAGE_ROWS));
  }
  const grid = withTax
    ? "lg:grid-cols-[minmax(0,1fr)_5.5rem_8rem_6.5rem_9rem_8.5rem_5.75rem]"
    : "lg:grid-cols-[minmax(0,1fr)_5.5rem_8rem_6.5rem_8.5rem_5.75rem]";
  return (
    <section aria-labelledby={`${list}-title`} className={cn(CARD, "overflow-hidden")}>
      <h2
        id={`${list}-title`}
        className="px-4 pt-4 pb-3 font-display text-[19px] font-bold sm:px-6"
      >
        {W.whatYouSell}
      </h2>
      <datalist id={list}>
        {items.map((i) => (
          <option key={i.id} value={i.name}>
            {[i.code, show.money(i.price_minor, i.currency)].filter(Boolean).join(", ")}
          </option>
        ))}
      </datalist>
      <div
        aria-hidden="true"
        className={cn(
          "grid gap-2 border-b border-border-strong px-6 pb-2.5 text-[13px] font-semibold text-muted max-lg:hidden",
          grid,
        )}
      >
        <span>{W.item}</span>
        <span className="text-right">{W.quantity}</span>
        <span className="text-right">{W.price}</span>
        <span className="text-right">{W.discount}</span>
        {withTax ? <span>{W.tax}</span> : null}
        <span className="text-right">{W.amount}</span>
        <span />
      </div>
      <ul className="divide-y divide-border">
        {lines.slice(first, first + PAGE_ROWS).map((line, i) => {
          const n = first + i + 1;
          const figures = priced.lines[first + i];
          const open = opened.includes(line.key);
          return (
            <li key={line.key} className="px-4 py-3 sm:px-6">
              <div className={cn("grid grid-cols-2 gap-2 lg:items-center", grid)}>
                <Cell label={W.item} wide>
                  <Input
                    list={list}
                    aria-label={W.inLine(W.item, n)}
                    autoComplete="off"
                    maxLength={500}
                    value={line.description}
                    onChange={(e) => describe(line, e.target.value)}
                  />
                </Cell>
                <Cell label={W.quantity}>
                  <Figure
                    label={W.inLine(W.quantity, n)}
                    value={line.quantity}
                    onChange={(quantity) => put(line.key, { quantity })}
                  />
                </Cell>
                <Cell label={W.price}>
                  <Figure
                    label={W.inLine(W.price, n)}
                    value={line.price}
                    onChange={(price) => put(line.key, { price })}
                  />
                </Cell>
                <Cell label={W.discount}>
                  <Figure
                    label={W.inLine(W.discount, n)}
                    value={line.discount}
                    onChange={(discount) => put(line.key, { discount })}
                  />
                </Cell>
                {withTax ? (
                  <Cell label={W.tax}>
                    <Select
                      aria-label={W.inLine(W.tax, n)}
                      value={line.tax ?? ""}
                      onChange={(e) => put(line.key, { tax: e.target.value || null })}
                    >
                      <option value="">{W.noTax}</option>
                      {taxes
                        .filter((t) => t.active || t.id === line.tax)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {W.taxOf(t.name, show.figure(rateOn(t, date)?.percent ?? 0))}
                          </option>
                        ))}
                    </Select>
                  </Cell>
                ) : null}
                <p className="flex items-center justify-between gap-2 font-semibold tabular-nums max-lg:col-span-1 lg:justify-end">
                  <span className="text-sm font-medium text-muted lg:hidden">{W.amount}</span>
                  {show.amount(figures?.shown ?? 0, currency)}
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-label={W.moreOf(n)}
                    onClick={() =>
                      setOpened(open ? opened.filter((k) => k !== line.key) : [...opened, line.key])
                    }
                    className={ICON}
                  >
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "size-5 transition-transform duration-150",
                        open && "rotate-180",
                      )}
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={W.removeLine(n)}
                    onClick={() => onChange(lines.filter((l) => l.key !== line.key))}
                    className={ICON}
                  >
                    <X className="size-5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              {open ? (
                <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_16rem]">
                  <Always label={W.note}>
                    <Input
                      aria-label={W.inLine(W.note, n)}
                      maxLength={1000}
                      autoComplete="off"
                      value={line.note}
                      onChange={(e) => put(line.key, { note: e.target.value })}
                    />
                  </Always>
                  <Always label={W.category}>
                    <Select
                      aria-label={W.inLine(W.category, n)}
                      value={line.account ?? categories[0]?.id}
                      onChange={(e) => put(line.key, { account: e.target.value })}
                    >
                      {options(categories)}
                    </Select>
                  </Always>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-4 py-1.5 sm:px-6">
        <button
          type="button"
          onClick={add}
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline"
        >
          <Plus className="size-[18px]" aria-hidden="true" />
          {W.addLine}
        </button>
        <LocalPages label={W.whatYouSell} {...at} />
      </div>
    </section>
  );
}

/** A field of a line. Its name stands above it on small screens, and once at the top on wide ones. */
function Cell({
  label,
  wide = false,
  children,
}: {
  label: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0", wide && "max-lg:col-span-2")}>
      <span aria-hidden="true" className="mb-1 block text-sm font-medium lg:hidden">
        {label}
      </span>
      {children}
    </div>
  );
}
function Always({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <span aria-hidden="true" className="mb-1 block text-sm font-medium">
        {label}
      </span>
      {children}
    </div>
  );
}
function Figure({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      aria-label={label}
      inputMode="decimal"
      autoComplete="off"
      maxLength={30}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="text-right tabular-nums"
    />
  );
}
