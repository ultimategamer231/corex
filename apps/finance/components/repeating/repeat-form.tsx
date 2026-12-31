"use client";

import { priceLines } from "@corex/core/pricing";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { useMemo, useState } from "react";
import { saveRepeating } from "@/app/(app)/invoices/repeating/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { type Labels, LabelsOfAll } from "@/components/labels/fields";
import { FieldError } from "@/components/money/fields";
import { type Choice, options } from "@/components/money/options";
import { type Line, SaleLines } from "@/components/selling/sale-lines";
import { Totals } from "@/components/selling/totals";
import { decimalOf, priceOf } from "@/lib/amounts";
import type { TypedLine } from "@/lib/sale-schema";
import type { Item } from "@/lib/selling";
import { showFor } from "@/lib/show";
import { rateOn, type Tax } from "@/lib/tax-rates";
import { words } from "@/words";

const S = words.selling;
const B = words.buying;
const W = words.repeating;

export type RepeatValues = {
  contact: string;
  currency: string;
  every: "week" | "month" | "year";
  count: string;
  start: string;
  ends: string;
  payDays: string;
  how: "draft" | "finish" | "email";
  included: boolean;
  reference: string;
  notes: string;
  lines: TypedLine[];
  revision?: number;
};

/** When something comes back, what happens then, and what stands on it. */
export function RepeatForm({
  kind,
  id,
  start,
  people,
  withEmail,
  canEmail,
  items,
  taxes,
  categories,
  currencies,
  country,
  rounding,
  labels,
  editing = false,
}: {
  kind: "invoice" | "bill";
  id: string;
  start: RepeatValues;
  people: Choice[];
  /** The customers with an email address. */
  withEmail: string[];
  canEmail: boolean;
  items: Item[];
  taxes: Tax[];
  categories: Choice[];
  currencies: string[];
  country: string;
  rounding: "invoice" | "line";
  labels: Labels;
  editing?: boolean;
}) {
  const invoice = kind === "invoice";
  const [contact, setContact] = useState(start.contact);
  const [currency, setCurrency] = useState(start.currency);
  const [date, setDate] = useState(start.start);
  const [how, setHow] = useState(start.how);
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
      taxGiven: l.taxAmount?.trim() ? priceOf(l.taxAmount, currency, country) : null,
    })),
    included,
    rounding,
  );
  const ways: Record<string, string> = W.ways[kind];
  const note =
    how !== "email"
      ? null
      : !canEmail
        ? W.emailOff
        : contact && !withEmail.includes(contact)
          ? W.noEmail
          : null;
  return (
    <ActionForm
      action={saveRepeating}
      resetOnSuccess={false}
      aria-label={editing ? W.edit[kind] : W.add[kind]}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="revision" value={start.revision ?? ""} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(lines.map(({ key: _key, ...line }) => line))}
      />
      <div className="flex flex-col gap-5">
        <div className={`${CARD} grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6 xl:grid-cols-4`}>
          <FormField
            name="contact"
            label={invoice ? S.customer : B.supplier}
            required
            className="sm:col-span-2"
          >
            <Select value={contact} onChange={(e) => setContact(e.target.value)}>
              <option value="">{words.contacts.choose}</option>
              {options(people)}
            </Select>
          </FormField>
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 sm:col-span-2">
            <FormField name="count" label={W.countLabel} required>
              <Input
                inputMode="numeric"
                maxLength={2}
                autoComplete="off"
                defaultValue={start.count}
              />
            </FormField>
            <FormField name="every" label={W.unit} required>
              <Select defaultValue={start.every}>
                {Object.entries(W.units).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <FormField name="start" label={editing ? W.startNext : W.start} required>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <FormField name="ends" label={W.ends} hint={W.endsHint}>
            <Input type="date" defaultValue={start.ends} />
          </FormField>
          <FormField name="pay_days" label={W.payDays}>
            <Input
              inputMode="numeric"
              maxLength={3}
              autoComplete="off"
              defaultValue={start.payDays}
            />
          </FormField>
          <FormField name="currency" label={S.currency} required>
            <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </FormField>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="how">{W.how}</Label>
            <Select
              id="how"
              name="how"
              value={how}
              aria-describedby={note ? "how-note" : undefined}
              onChange={(e) => setHow(e.target.value as RepeatValues["how"])}
            >
              {Object.entries(ways).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            {note ? (
              <p id="how-note" className="text-sm text-warning">
                {note}
              </p>
            ) : null}
          </div>
          {taxes.length > 0 ? (
            <FormField name="tax_included" label={S.prices} className="sm:col-span-2">
              <Select
                value={String(included)}
                onChange={(e) => setIncluded(e.target.value === "true")}
              >
                <option value="false">{S.pricesWithout}</option>
                <option value="true">{S.pricesWith}</option>
              </Select>
            </FormField>
          ) : null}
          <LabelsOfAll labels={labels} lines={lines} onChange={setLines} />
        </div>
        <SaleLines
          buying={!invoice}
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
          labels={labels}
        />
        <FieldError name="lines" />
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className={`${CARD} flex flex-col gap-5 p-4 sm:p-6`}>
            {invoice ? (
              <FormField name="reference" label={S.reference}>
                <Input maxLength={80} autoComplete="off" defaultValue={start.reference} />
              </FormField>
            ) : null}
            <FormField name="notes" label={invoice ? S.words : B.notes}>
              <Textarea rows={3} maxLength={2000} defaultValue={start.notes} />
            </FormField>
          </div>
          <div className={`${CARD} p-4 sm:p-6`}>
            <Totals priced={priced} currency={currency} included={included} show={show} />
            <SubmitButton variant="accent" size="lg" className="mt-5 w-full">
              {W.save}
            </SubmitButton>
          </div>
        </div>
      </div>
    </ActionForm>
  );
}
