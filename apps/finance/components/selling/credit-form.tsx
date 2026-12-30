"use client";

import { type CreditLine, creditPart } from "@corex/core/pricing";
import { Input } from "@corex/ui/components/input";
import { cn } from "@corex/ui/lib/utils";
import { useMemo, useState } from "react";
import { creditInvoice } from "@/app/(app)/invoices/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { FieldError } from "@/components/money/fields";
import { decimalOf, minorOf } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.selling.crediting;
export type Creditable = CreditLine & { id: string; description: string };
type Part = { line: Creditable; ask: { quantity: string } | { amount: number } };
type Typed = { quantity: string; amount: string };

/** Takes all or a part of an invoice back (FIN-18). The database works the sums out again. */
export function CreditForm({
  id,
  invoice,
  lines,
  included,
  currency,
  open,
  country,
  today,
}: {
  id: string;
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
  const [all, setAll] = useState(true);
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
  const worked = parts.map((p) => ({ ...p, sum: creditPart(p.line, p.ask, included) }));
  const wrong = worked.find((p) => p.sum === null);
  const total = worked.reduce((sum, p) => sum + (p.sum?.total ?? 0), 0);
  const put = (line: string, change: Partial<Typed>) =>
    setTyped((now) => ({
      ...now,
      [line]: { quantity: "", amount: "", ...change },
    }));
  return (
    <ActionForm
      action={creditInvoice}
      resetOnSuccess={false}
      aria-label={words.selling.credit}
      className="max-w-4xl"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="invoice" value={invoice} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(wrong ? [] : worked.map((p) => ({ line: p.line.id, ...p.ask })))}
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
