"use client";

import type { Priced } from "@corex/core/pricing";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { ChevronDown, CircleAlert, Plus, X } from "lucide-react";
import type * as React from "react";
import { useId, useState } from "react";
import { CARD } from "@/components/card";
import { type Labels, LabelsOfLine } from "@/components/labels/fields";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { type Choice, options } from "@/components/money/options";
import { decimalOf, forInput } from "@/lib/amounts";
import { PAGE_ROWS } from "@/lib/pages";
import type { TypedLine } from "@/lib/sale-schema";
import type { Item } from "@/lib/selling";
import type { Show } from "@/lib/show";
import { type Tax, taxName } from "@/lib/tax-rates";
import { words } from "@/words";

const W = words.selling;
const B = words.buying;
const T = words.stock;
export type Line = TypedLine & { key: number };
const ICON =
  "grid size-11 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-ink";

/**
 * What is sold or bought, ten lines at a time. Choosing something from the list fills in what is
 * known of it. A line of a bill shows its category at once, because every one needs it.
 */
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
  labels,
  buying = false,
  title = buying ? B.whatYouBought : W.whatYouSell,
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
  /** The projects and branches to choose for a line. */
  labels?: Labels;
  buying?: boolean;
  title?: string;
}) {
  const list = useId();
  const [made, setMade] = useState(lines.length);
  const [opened, setOpened] = useState<number[]>([]);
  const { first, ...at } = useLocalPages(lines.length);
  const withTax = taxes.length > 0;
  const put = (key: number, change: Partial<Line>) =>
    onChange(lines.map((l) => (l.key === key ? { ...l, ...change } : l)));

  const itemOf = (line: Line) => items.find((i) => i.id === line.item);
  const counted = (line: Line) => buying && line.counted === true;
  /** What is left on the shelf for this line, when there is something to say about it. */
  function leftFor(line: Line) {
    const item = buying ? undefined : itemOf(line);
    if (item?.left === undefined) return null;
    const wanted = lines
      .filter((l) => l.item === item.id)
      .reduce((sum, l) => sum + Number(decimalOf(l.quantity, country, 4) ?? 0), 0);
    const left = T.amount(show.figure(item.left), item.unit);
    if (wanted <= item.left) return { text: T.onSale.left(left), few: false };
    return { text: item.left > 0 ? T.onSale.tooMany(left) : T.onSale.noneLeft, few: true };
  }

  function describe(line: Line, text: string) {
    const item = items.find((i) => i.name === text || (i.code !== null && i.code === text));
    // Counted goods have one category; another thing in the same line has to choose its own.
    const other = counted(line) ? { account: null, counted: false } : {};
    if (!item) return put(line.key, { description: text, item: null, ...other });
    // What it is sold for says nothing about what it cost.
    if (buying)
      return put(line.key, {
        item: item.id,
        description: item.name,
        tax: item.tax_id,
        ...(item.tracked ? { account: null, counted: true } : other),
      });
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
        account: buying ? (lines.at(-1)?.account ?? null) : null,
        project: lines.at(-1)?.project ?? null,
        branch: lines.at(-1)?.branch ?? null,
        note: "",
      },
    ]);
    setMade(made + 1);
    at.setPage(Math.ceil((lines.length + 1) / PAGE_ROWS));
  }
  // The third one is the discount, or the category on a bill.
  const grid = withTax
    ? buying
      ? "xl:grid-cols-[minmax(0,1fr)_4.75rem_6.5rem_9.5rem_9.5rem_7rem_5.75rem]"
      : "xl:grid-cols-[minmax(0,1fr)_4.75rem_7rem_5.75rem_9.5rem_7.25rem_5.75rem]"
    : buying
      ? "xl:grid-cols-[minmax(0,1fr)_5.5rem_8rem_11rem_8.5rem_5.75rem]"
      : "xl:grid-cols-[minmax(0,1fr)_5.5rem_8rem_6.5rem_8.5rem_5.75rem]";
  const discount = (line: Line, n: number) => (
    <Figure
      label={W.inLine(W.discount, n)}
      value={line.discount}
      onChange={(value) => put(line.key, { discount: value })}
    />
  );
  const category = (line: Line, n: number) => (
    <Select
      aria-label={W.inLine(W.category, n)}
      value={line.account ?? (buying ? "" : categories[0]?.id)}
      onChange={(e) => put(line.key, { account: e.target.value || null })}
    >
      {buying ? <option value="">{B.chooseCategory}</option> : null}
      {options(categories)}
    </Select>
  );
  return (
    <section aria-labelledby={`${list}-title`} className={cn(CARD, "overflow-hidden")}>
      <h2
        id={`${list}-title`}
        className="px-4 pt-4 pb-3 font-display text-[19px] font-bold sm:px-6"
      >
        {title}
      </h2>
      <datalist id={list}>
        {items.map((i) => (
          <option key={i.id} value={i.name}>
            {(buying ? [i.code] : [i.code, show.money(i.price_minor, i.currency)])
              .filter(Boolean)
              .join(", ")}
          </option>
        ))}
      </datalist>
      <div
        aria-hidden="true"
        className={cn(
          "grid gap-2 border-b border-border-strong px-6 pb-2.5 text-[13px] font-semibold text-muted max-xl:hidden",
          grid,
        )}
      >
        <span>{W.item}</span>
        <span className="text-right">{W.quantity}</span>
        <span className="text-right">{W.price}</span>
        {buying ? <span>{W.category}</span> : <span className="text-right">{W.discount}</span>}
        {withTax ? <span>{W.tax}</span> : null}
        <span className="text-right">{W.amount}</span>
        <span />
      </div>
      <ul className="divide-y divide-border">
        {lines.slice(first, first + PAGE_ROWS).map((line, i) => {
          const n = first + i + 1;
          const figures = priced.lines[first + i];
          const open = opened.includes(line.key);
          const left = leftFor(line);
          return (
            <li key={line.key} className="px-4 py-3 sm:px-6">
              <div className={cn("grid grid-cols-2 gap-2 xl:items-center", grid)}>
                <Cell label={W.item} wide>
                  <Input
                    list={list}
                    aria-label={W.inLine(W.item, n)}
                    autoComplete="off"
                    maxLength={500}
                    value={line.description}
                    readOnly={Boolean(line.delivery)}
                    aria-describedby={left ? `${list}-left-${line.key}` : undefined}
                    onChange={(e) => describe(line, e.target.value)}
                  />
                </Cell>
                <Cell label={W.quantity}>
                  <Figure
                    label={W.inLine(W.quantity, n)}
                    value={line.quantity}
                    readOnly={Boolean(line.delivery)}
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
                <Cell label={buying ? W.category : W.discount} wide={buying}>
                  {!buying ? (
                    discount(line, n)
                  ) : counted(line) ? (
                    <p className="flex min-h-11 items-center text-ink-soft">{T.onSale.category}</p>
                  ) : (
                    category(line, n)
                  )}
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
                            {taxName(t, date, show)}
                          </option>
                        ))}
                    </Select>
                  </Cell>
                ) : null}
                <p className="flex items-center justify-between gap-2 font-semibold tabular-nums max-xl:col-span-1 xl:justify-end">
                  <span className="text-sm font-medium text-muted xl:hidden">{W.amount}</span>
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
              {left ? (
                <p
                  id={`${list}-left-${line.key}`}
                  className={cn(
                    "mt-1.5 flex items-start gap-1.5 text-sm",
                    left.few ? "font-medium text-warning" : "text-muted",
                  )}
                >
                  {left.few ? (
                    <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  ) : null}
                  {left.text}
                </p>
              ) : null}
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
                  <Always label={buying ? W.discount : W.category}>
                    {buying ? discount(line, n) : category(line, n)}
                  </Always>
                  {buying && line.tax ? (
                    <>
                      <Always label={B.taxAsWritten} hint={B.taxAsWrittenHint}>
                        <Figure
                          label={W.inLine(B.taxAsWritten, n)}
                          value={line.taxAmount ?? ""}
                          onChange={(taxAmount) => put(line.key, { taxAmount })}
                        />
                      </Always>
                      <Always label={B.claim}>
                        <Figure
                          label={W.inLine(B.claim, n)}
                          value={line.claim ?? ""}
                          placeholder={show.figure(
                            taxes.find((t) => t.id === line.tax)?.claim ?? 100,
                          )}
                          onChange={(claim) => put(line.key, { claim })}
                        />
                      </Always>
                    </>
                  ) : null}
                  {labels && !counted(line) ? (
                    <div className="col-span-full grid gap-2 empty:hidden sm:grid-cols-2">
                      <LabelsOfLine
                        labels={labels}
                        line={line}
                        n={n}
                        onChange={(next) => put(line.key, next)}
                      />
                    </div>
                  ) : null}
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
        <LocalPages label={title} {...at} />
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
    <div className={cn("min-w-0", wide && "max-xl:col-span-2")}>
      <span aria-hidden="true" className="mb-1 block text-sm font-medium xl:hidden">
        {label}
      </span>
      {children}
    </div>
  );
}
function Always({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <span aria-hidden="true" className="mb-1 block text-sm font-medium">
        {label}
      </span>
      {children}
      {hint ? <p className="mt-1 text-sm text-muted">{hint}</p> : null}
    </div>
  );
}
function Figure({
  label,
  value,
  onChange,
  placeholder,
  readOnly,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  readOnly?: boolean;
}) {
  return (
    <Input
      placeholder={placeholder}
      readOnly={readOnly}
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
