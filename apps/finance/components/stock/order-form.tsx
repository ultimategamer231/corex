"use client";

import { priceLines } from "@corex/core/pricing";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { useMemo, useState } from "react";
import { saveOrder } from "@/app/(app)/stock/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { type Labels, LabelsOfAll } from "@/components/labels/fields";
import { FieldError, PersonField } from "@/components/money/fields";
import type { Choice } from "@/components/money/options";
import { type Line, SaleLines } from "@/components/selling/sale-lines";
import { Totals } from "@/components/selling/totals";
import { decimalOf, priceOf } from "@/lib/amounts";
import type { TypedLine } from "@/lib/sale-schema";
import type { Item } from "@/lib/selling";
import { showFor } from "@/lib/show";
import { rateOn, type Tax } from "@/lib/tax-rates";
import { words } from "@/words";

const S = words.selling;
const W = words.stock.orders;

export type OrderValues = {
  contact: string;
  currency: string;
  date: string;
  expected: string;
  included: boolean;
  notes: string;
  lines: TypedLine[];
  revision?: number;
};

/** What the business wants from a supplier. Nothing is booked before the goods or the bill come. */
export function OrderForm({
  id,
  start,
  suppliers,
  items,
  taxes,
  categories,
  currencies,
  country,
  rounding,
  labels,
  editing = false,
}: {
  id: string;
  start: OrderValues;
  suppliers: Choice[];
  items: Item[];
  taxes: Tax[];
  categories: Choice[];
  currencies: string[];
  country: string;
  rounding: "invoice" | "line";
  labels: Labels;
  editing?: boolean;
}) {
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
  return (
    <ActionForm action={saveOrder} resetOnSuccess={false} aria-label={editing ? W.edit : W.add}>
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
              label={W.supplier}
              nameLabel={words.buying.newSupplier}
              none={words.buying.noSupplier}
              people={suppliers}
              value={contact}
              onChange={setContact}
              required
            />
          </div>
          <FormField name="date" label={W.day} required>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <FormField name="expected" label={W.expected}>
            <Input type="date" min={date} defaultValue={start.expected} />
          </FormField>
          <FormField name="currency" label={S.currency} required>
            <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </FormField>
          {taxes.length > 0 ? (
            <FormField name="tax_included" label={S.prices}>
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
          buying
          title={W.lines}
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
          <div className={`${CARD} p-4 sm:p-6`}>
            <FormField name="notes" label={W.notes} hint={W.notesHint}>
              <Textarea rows={3} maxLength={2000} defaultValue={start.notes} />
            </FormField>
          </div>
          <div className={`${CARD} p-4 sm:p-6`}>
            <Totals priced={priced} currency={currency} included={included} show={show} />
            <p className="my-4 text-sm text-muted">{W.finishAbout}</p>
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
