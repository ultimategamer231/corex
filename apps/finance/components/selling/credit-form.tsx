"use client";

import { type CreditLine, creditPart } from "@corex/core/pricing";
import { Input } from "@corex/ui/components/input";
import { cn } from "@corex/ui/lib/utils";
import { useMemo, useState } from "react";
import { creditBill } from "@/app/(app)/bills/actions";
import { creditInvoice } from "@/app/(app)/invoices/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { FieldError } from "@/components/money/fields";
import { decimalOf, minorOf } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const B = words.stock.back;
const SIDES = {
  customer: { action: creditInvoice, W: words.selling.crediting },
  supplier: { action: creditBill, W: { ...words.selling.crediting, ...words.buying.crediting } },
};
export type Creditable = CreditLine & {
  id: string;
  description: string;
  /** Set when this line shows its tax inside, whatever the others do: it is only tax. */
  included?: boolean;
  /** Goods that are counted: how many can still go back. */
  goods?: number;
};
type Part = { line: Creditable; ask: { quantity: string } | { amount: number } };
type Typed = { quantity: string; amount: string };

/**
 * Takes all or a part of an invoice or bill back (FIN-18). The database works the sums out again.
 * A supplier credits amounts; how many went back is only a way to type one.
 */
export function CreditForm({
  side = "customer",
  id,
  invoice,
  lines,
  included,
  currency,
  open,
  country,
  today,
}: {
  side?: keyof typeof SIDES;
  id: string;
  /** Or the bill. */
  invoice: string;
  /** Only lines with something left. */
  lines: Creditable[];
  included: boolean;
  currency: string;
  /** What the customer still has to pay for the invoice. */
  open: number;
  country: string;
  today: string;
}) {
  const { action, W } = SIDES[side];
  const buying = side === "supplier";
  const [all, setAll] = useState(true);
  const [moved, setMoved] = useState(true);
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  const show = useMemo(() => showFor(country), [country]);
  const money = (minor: number) => show.money(minor, currency);
  const { first, ...pages } = useLocalPages(lines.length);

  const parts = lines.flatMap((line): Part[] => {
    if (all) return [{ line, ask: { amount: line.left } }];
    const { quantity = "", amount = "" } = typed[line.id] ?? {};
    if (quantity.trim())
      return [{ line, ask: { quantity: decimalOf(quantity, country, 4) ?? "" } }];
    if (amount.trim()) return [{ line, ask: { amount: minorOf(amount, currency, country) ?? 0 } }];
    return [];
  });
  const worked = parts.map((p) => ({
    ...p,
    sum: creditPart(p.line, p.ask, p.line.included ?? included),
  }));
  const wrong = worked.find((p) => p.sum === null);
  /** How many of a line go back on the shelf, or to the supplier. */
  const goodsOf = ({ line, ask }: Part) =>
    line.goods === undefined || !moved
      ? 0
      : all
        ? line.goods
        : Number("quantity" in ask ? ask.quantity : 0);
  const withGoods = parts.some(
    (p) => p.line.goods !== undefined && p.line.goods > 0 && (all || "quantity" in p.ask),
  );
  const total = worked.reduce((sum, p) => sum + (p.sum?.total ?? 0), 0);
  const put = (line: string, change: Partial<Typed>) =>
    setTyped((now) => ({
      ...now,
      [line]: { quantity: "", amount: "", ...change },
    }));
  return (
    <ActionForm
      action={action}
      resetOnSuccess={false}
      aria-label={buying ? words.buying.credit : words.selling.credit}
      className="max-w-4xl"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="invoice" value={invoice} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(
          wrong
            ? []
            : worked.map((p) => {
                const goods = goodsOf(p);
                return {
                  line: p.line.id,
                  ...(buying
                    ? { amount: p.sum?.shown ?? 0, ...(goods > 0 ? { quantity: goods } : {}) }
                    : { ...p.ask, ...(p.line.goods === undefined ? {} : { goods }) }),
                };
              }),
        )}
      />
      <div className={cn(CARD, "overflow-hidden")}>
        <fieldset className="px-4 pt-4 pb-3 sm:px-6">
          <legend className="float-left mb-1 w-full font-display text-[19px] font-bold">
            {W.how}
          </legend>
          <div className="clear-both flex flex-wrap gap-x-6">
            {[true, false].map((value) => (
              <label key={String(value)} className="flex min-h-11 items-center gap-2.5">
                <input
                  type="radio"
                  name="how"
                  value={value ? "all" : "part"}
                  checked={all === value}
                  onChange={() => setAll(value)}
                  className="size-5 accent-primary"
                />
                {value ? W.all : W.part}
              </label>
            ))}
          </div>
        </fieldset>
        {all ? null : (
          <>
            <ul className="divide-y divide-border border-t border-border">
              {lines.slice(first, first + 10).map((line) => {
                const now = typed[line.id];
                return (
                  <li
                    key={line.id}
                    className="grid gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_10rem_10rem] sm:items-end sm:px-6"
                  >
                    <p className="min-w-0 sm:self-center">
                      <span className="font-semibold break-words">{line.description}</span>
                      <span className="block text-sm text-muted">
                        {W.left(show.figure(line.quantity), money(line.left))}
                      </span>
                    </p>
                    <label className="text-sm font-medium">
                      <span aria-hidden="true" className="mb-1 block">
                        {W.back}
                      </span>
                      <Input
                        aria-label={W.row(W.back, line.description)}
                        inputMode="decimal"
                        autoComplete="off"
                        maxLength={20}
                        value={now?.quantity ?? ""}
                        onChange={(e) => put(line.id, { quantity: e.target.value })}
                        className="text-right tabular-nums"
                      />
                    </label>
                    <label className="text-sm font-medium">
                      <span aria-hidden="true" className="mb-1 block">
                        {W.lessBy}
                      </span>
                      <Input
                        aria-label={W.row(W.lessBy, line.description)}
                        inputMode="decimal"
                        autoComplete="off"
                        maxLength={30}
                        value={now?.amount ?? ""}
                        onChange={(e) => put(line.id, { amount: e.target.value })}
                        className="text-right tabular-nums"
                      />
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="flex justify-end px-4 sm:px-6">
              <LocalPages label={W.part} {...pages} />
            </div>
          </>
        )}
        <div className="grid gap-x-4 gap-y-5 border-t border-border p-4 sm:grid-cols-[minmax(0,1fr)_12rem] sm:p-6">
          <FormField name="reason" label={W.why} hint={W.whyHint} required>
            <Input maxLength={500} autoComplete="off" />
          </FormField>
          <FormField name="date" label={W.date} required>
            <Input type="date" defaultValue={today} max={today} />
          </FormField>
          {buying ? (
            <FormField name="number" label={words.buying.crediting.number}>
              <Input maxLength={60} autoComplete="off" />
            </FormField>
          ) : null}
          {withGoods ? (
            <div className="sm:col-span-2">
              <label className="flex min-h-11 items-center gap-2.5 font-medium">
                <input
                  type="checkbox"
                  checked={moved}
                  onChange={(e) => setMoved(e.target.checked)}
                  aria-describedby="goods-back"
                  className="size-5 shrink-0 accent-primary"
                />
                {buying ? B.went : B.came}
              </label>
              <p id="goods-back" className="pl-[30px] text-sm text-muted">
                {buying ? B.wentHint : B.cameHint}
              </p>
            </div>
          ) : null}
          <div role="status" className="sm:col-span-2">
            {wrong ? (
              <p className="font-medium text-danger">
                {words.selling.errors.creditLine(wrong.line.description)}
              </p>
            ) : (
              <>
                <p className="text-sm text-muted">{W.total}</p>
                <p className="font-display text-[26px] leading-tight font-bold tabular-nums">
                  {money(total)}
                </p>
                {total > 0 && open > 0 ? (
                  <p className="mt-1 text-ink-soft">{W.opens(money(Math.min(total, open)))}</p>
                ) : null}
                {total > open ? (
                  <p className="text-ink-soft">{W.credit(money(total - open))}</p>
                ) : null}
              </>
            )}
          </div>
          <div className="sm:col-span-2">
            <FieldError name="lines" />
            <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
              {W.save}
            </SubmitButton>
          </div>
        </div>
      </div>
    </ActionForm>
  );
}
