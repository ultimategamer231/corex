"use client";

import { type Priced, priceLines } from "@corex/core/pricing";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { useEffect, useMemo, useState, useTransition } from "react";
import { customerNow, saveInvoice, saveQuote } from "@/app/(app)/invoices/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { FieldError, PersonField, RateInput } from "@/components/money/fields";
import { type Choice } from "@/components/money/options";
import { decimalOf, priceOf } from "@/lib/amounts";
import type { TypedLine } from "@/lib/sale-schema";
import type { Item } from "@/lib/selling";
import { type Show, showFor } from "@/lib/show";
import { rateOn, type Tax } from "@/lib/tax-rates";
import { words } from "@/words";
import { type Line, SaleLines } from "./sale-lines";

const W = words.selling;

export type SaleValues = {
  contact: string;
  currency: string;
  date: string;
  until: string;
  reference: string;
  included: boolean;
  notes: string;
  lines: TypedLine[];
  revision?: number;
};

/** Writes a quote or an invoice, new or not finished yet. */
export function SaleForm({
  kind,
  id,
  start,
  customers,
  items,
  taxes,
  categories,
  currencies,
  main,
  country,
  rounding,
  editing = false,
}: {
  kind: "invoice" | "quote";
  id: string;
  start: SaleValues;
  customers: Choice[];
  items: Item[];
  taxes: Tax[];
  categories: Choice[];
  currencies: string[];
  main: string;
  country: string;
  rounding: "invoice" | "line";
  editing?: boolean;
}) {
  const invoice = kind === "invoice";
  const [contact, setContact] = useState(start.contact);
  const [currency, setCurrency] = useState(start.currency);
  const [date, setDate] = useState(start.date);
  const [pressed, setPressed] = useState<"draft" | "finish">("draft");
  const [included, setIncluded] = useState(start.included);
  const [lines, setLines] = useState<Line[]>(() => start.lines.map((l, key) => ({ key, ...l })));
  const show = useMemo(() => showFor(country), [country]);
  const priced = priceLines(
    lines.map((l) => ({
      quantity: decimalOf(l.quantity, country, 4) ?? "0",
      price: priceOf(l.price, currency, country) ?? 0,
      discount: decimalOf(l.discount, country, 2) ?? "0",
      tax: rateOn(
        taxes.find((t) => t.id === l.tax),
        date,
      ),
    })),
    included,
    rounding,
  );
  const usesTax = taxes.length > 0;
  return (
    <ActionForm
      action={invoice ? saveInvoice : saveQuote}
      resetOnSuccess={false}
      aria-label={
        editing
          ? invoice
            ? W.form.editInvoice
            : W.form.editQuote
          : invoice
            ? W.form.invoice
            : W.form.quote
      }
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="revision" value={start.revision ?? ""} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(lines.map(({ key: _key, ...line }) => line))}
      />
      <div className="flex flex-col gap-5">
        <div className={`${CARD} grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6 xl:grid-cols-4`}>
          <div className="sm:col-span-2">
            <PersonField
              name="party_id"
              nameField="party_name"
              label={W.customer}
              nameLabel={W.newCustomer}
              none={W.noCustomer}
              people={customers}
              value={contact}
              onChange={setContact}
              required
            />
            <CustomerNow contact={contact} />
          </div>
          <FormField name="date" label={invoice ? W.date : W.dateQuote} required>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <FormField name="until" label={invoice ? W.payBy : W.valid} required>
            <Input type="date" defaultValue={start.until} />
          </FormField>
          <FormField name="currency" label={W.currency} required>
            <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </FormField>
          {usesTax ? (
            <FormField name="tax_included" label={W.prices}>
              <Select
                value={String(included)}
                onChange={(e) => setIncluded(e.target.value === "true")}
              >
                <option value="false">{W.pricesWithout}</option>
                <option value="true">{W.pricesWith}</option>
              </Select>
            </FormField>
          ) : null}
          <FormField name="reference" label={W.reference}>
            <Input maxLength={80} autoComplete="off" defaultValue={start.reference} />
          </FormField>
          {invoice ? <RateInput key={currency} main={main} currency={currency} /> : null}
        </div>

        <SaleLines
          lines={lines}
          onChange={setLines}
          priced={priced}
          items={items}
          taxes={taxes}
          date={date}
          categories={categories}
          currency={currency}
          country={country}
          show={show}
        />
        <FieldError name="lines" />

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className={`${CARD} p-4 sm:p-6`}>
            <FormField name="notes" label={W.words} hint={W.wordsHint}>
              <Textarea rows={4} maxLength={2000} defaultValue={start.notes} />
            </FormField>
          </div>
          <div className={`${CARD} p-4 sm:p-6`}>
            <Totals priced={priced} currency={currency} included={included} show={show} />
            <p className="my-4 text-sm text-muted">
              {invoice ? W.finishAbout : W.finishQuoteAbout}
            </p>
            <div className="flex flex-col gap-2.5">
              {/* The first one is what the Enter key presses: it never finishes anything. */}
              {(["draft", "finish"] as const).map((then) => (
                <SubmitButton
                  key={then}
                  name="then"
                  value={then}
                  variant={then === "draft" ? "secondary" : "accent"}
                  size={then === "draft" ? "md" : "lg"}
                  pressed={pressed === then}
                  onClick={() => setPressed(then)}
                >
                  {then === "draft" ? W.saveDraft : W.finish}
                </SubmitButton>
              ))}
            </div>
          </div>
        </div>
      </div>
    </ActionForm>
  );
}

function Totals({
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

/** What this customer still owes, so nobody sells on without knowing it. */
function CustomerNow({ contact }: { contact: string }) {
  const [now, setNow] = useState<{ contact: string; says: string[] }>({ contact: "", says: [] });
  const [, start] = useTransition();
  useEffect(() => {
    if (!contact || contact === "new") return;
    let left = false;
    start(async () => {
      // Without internet the form still works; only this hint is missing.
      const says = await customerNow(contact).catch(() => []);
      if (!left) setNow({ contact, says });
    });
    return () => {
      left = true;
    };
  }, [contact]);
  if (now.contact !== contact || now.says.length === 0) return null;
  return (
    <p role="status" className="mt-2 text-sm text-ink-soft">
      {now.says.join(" ")}
    </p>
  );
}
