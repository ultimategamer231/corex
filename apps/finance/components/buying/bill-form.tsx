"use client";

import { priceLines } from "@corex/core/pricing";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { FileText } from "lucide-react";
import { useMemo, useState } from "react";
import { saveBill, supplierNow, usualCategory } from "@/app/(app)/bills/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { type Labels, LabelsOfAll } from "@/components/labels/fields";
import { FieldError, PersonField, RateInput } from "@/components/money/fields";
import { type Choice, options } from "@/components/money/options";
import { Photos } from "@/components/money/photos";
import { ContactNow } from "@/components/selling/contact-now";
import { type Line, SaleLines } from "@/components/selling/sale-lines";
import { Totals } from "@/components/selling/totals";
import { decimalOf, priceOf } from "@/lib/amounts";
import type { StoredFile } from "@/lib/files";
import type { TypedLine } from "@/lib/sale-schema";
import type { Item } from "@/lib/selling";
import { showFor } from "@/lib/show";
import { rateOn, type Tax } from "@/lib/tax-rates";
import { words } from "@/words";

const S = words.selling;
const W = words.buying;

export type BillValues = {
  contact: string;
  currency: string;
  number: string;
  date: string;
  until: string;
  included: boolean;
  notes: string;
  goods: string;
  lines: TypedLine[];
  revision?: number;
};

/** Writes down a bill of a supplier, with its photo beside it. */
export function BillForm({
  id,
  start,
  suppliers,
  items,
  taxes,
  categories,
  currencies,
  main,
  country,
  rounding,
  goods,
  labels,
  maxMb,
  photos = [],
  editing = false,
  version,
}: {
  id: string;
  start: BillValues;
  suppliers: Choice[];
  items: Item[];
  taxes: Tax[];
  categories: Choice[];
  currencies: string[];
  main: string;
  country: string;
  rounding: "invoice" | "line";
  /** Bills this one of customs or transport can belong to. */
  goods: Choice[];
  labels: Labels;
  maxMb: number;
  /** Those of a draft. */
  photos?: StoredFile[];
  editing?: boolean;
  /** Of a draft: what this is called when somebody else saves first, and the version opened. */
  version?: { next: string; uses?: string };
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
      taxGiven: l.taxAmount?.trim() ? priceOf(l.taxAmount, currency, country) : null,
    })),
    included,
    rounding,
  );

  function choose(supplier: string) {
    setContact(supplier);
    if (!supplier || supplier === "new" || editing) return;
    // Most suppliers always sell the same: the first line starts with the category of last time.
    void usualCategory(supplier)
      .catch(() => null)
      .then((account) => {
        if (!account || !categories.some((c) => c.id === account)) return;
        setLines((now) =>
          now.map((l, i) => (i === 0 && !l.account && !l.price ? { ...l, account } : l)),
        );
      });
  }
  return (
    <ActionForm
      action={saveBill}
      work={photos.length > 0 ? undefined : "bill"}
      resetOnSuccess={false}
      aria-label={editing ? W.form.edit : W.form.add}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="revision" value={start.revision ?? ""} />
      {version ? (
        <>
          <input type="hidden" name="version" value={version.next} />
          <input type="hidden" name="uses" value={version.uses ?? ""} />
        </>
      ) : null}
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(lines.map(({ key: _key, ...line }) => line))}
      />
      <div className="flex flex-col gap-5">
        <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <div className="flex flex-col gap-3">
            <KeptPhotos photos={photos} />
            <Photos maxMb={maxMb} />
          </div>
          <div className={`${CARD} grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6 xl:grid-cols-4`}>
            <div className="sm:col-span-2">
              <PersonField
                name="party_id"
                nameField="party_name"
                label={W.supplier}
                nameLabel={W.newSupplier}
                none={W.noSupplier}
                people={suppliers}
                value={contact}
                onChange={choose}
                required
              />
              <ContactNow contact={contact} ask={supplierNow} />
            </div>
            <FormField name="number" label={W.number} hint={W.numberHint} className="sm:col-span-2">
              <Input maxLength={60} autoComplete="off" defaultValue={start.number} />
            </FormField>
            <FormField name="date" label={W.date} required>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </FormField>
            <FormField name="until" label={W.payUntil}>
              <Input type="date" defaultValue={start.until} />
            </FormField>
            <FormField name="currency" label={S.currency} required>
              <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </FormField>
            {taxes.length > 0 ? (
              <FormField name="tax_included" label={W.prices}>
                <Select
                  value={String(included)}
                  onChange={(e) => setIncluded(e.target.value === "true")}
                >
                  <option value="false">{S.pricesWithout}</option>
                  <option value="true">{S.pricesWith}</option>
                </Select>
              </FormField>
            ) : null}
            <RateInput key={currency} main={main} currency={currency} />
            <LabelsOfAll labels={labels} lines={lines} onChange={setLines} />
          </div>
        </div>

        <SaleLines
          buying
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
            {goods.length > 0 ? (
              <FormField name="goods" label={W.goods} hint={W.goodsHint}>
                <Select defaultValue={start.goods}>
                  <option value="">{W.noGoods}</option>
                  {options(goods)}
                </Select>
              </FormField>
            ) : null}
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

/** The photos a draft has already. One that is not wanted any more is unticked. */
function KeptPhotos({ photos }: { photos: StoredFile[] }) {
  if (photos.length === 0) return null;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-1">
      {photos.map((photo, i) => (
        <li key={photo.id} className={`${CARD} overflow-hidden`}>
          <div className="grid min-h-24 place-items-center">
            {photo.picture ? (
              // eslint-disable-next-line @next/next/no-img-element -- a private file with an address for five minutes
              <img src={photo.url} alt="" className="max-h-40 w-full object-contain" />
            ) : (
              <FileText className="size-10 text-primary" aria-hidden="true" />
            )}
          </div>
          <label className="flex min-h-11 items-center gap-2.5 border-t border-border px-3 text-sm font-medium">
            <input
              type="checkbox"
              name="keep"
              value={photo.id}
              defaultChecked
              className="size-5 accent-primary"
            />
            {W.keepPhoto(i + 1)}
          </label>
        </li>
      ))}
    </ul>
  );
}
