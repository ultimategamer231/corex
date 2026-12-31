"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { useMemo, useState } from "react";
import { saveChange } from "@/app/(app)/stock/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { type Labels, usesLabels } from "@/components/labels/fields";
import { FieldError } from "@/components/money/fields";
import { type Choice, options } from "@/components/money/options";
import { priceOf } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import type { ChangeKind } from "@/lib/stock-schema";
import { START_FROM } from "@/lib/stock-schema";
import { words } from "@/words";
import { GoodsLines, type GoodsLine } from "./goods-lines";

const W = words.stock.changes;

/** What was there before counting began, and what left without a sale. */
export function StockChangeForm({
  id,
  kinds,
  start,
  goods,
  categories,
  labels,
  currency,
  country,
  today,
}: {
  id: string;
  /** Staff write down only what broke. */
  kinds: ChangeKind[];
  start: { kind: ChangeKind; item: string };
  goods: Choice[];
  /** Where goods the business used count, the usual one first. */
  categories: Choice[];
  labels: Labels;
  currency: string;
  country: string;
  today: string;
}) {
  const show = useMemo(() => showFor(country), [country]);
  const [kind, setKind] = useState(start.kind);
  const [lines, setLines] = useState<GoodsLine[]>([
    { key: 0, item: start.item, quantity: "", price: "" },
  ]);
  const before = kind === "start";
  const total = lines.reduce((sum, l) => sum + (priceOf(l.price, currency, country) ?? 0), 0);
  return (
    <ActionForm
      action={saveChange}
      resetOnSuccess={false}
      aria-label={before ? W.formStart : W.form}
      className="max-w-3xl"
    >
      <input type="hidden" name="id" value={id} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(
          lines.map((l) => ({ item: l.item, quantity: l.quantity, cost: l.price })),
        )}
      />
      <div className={cn(CARD, "grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6")}>
        {kinds.length > 1 ? (
          <FormField name="kind" label={W.kind} required>
            <Select value={kind} onChange={(e) => setKind(e.target.value as ChangeKind)}>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {W.kinds[k]}
                </option>
              ))}
            </Select>
          </FormField>
        ) : (
          <input type="hidden" name="kind" value={kind} />
        )}
        <FormField name="date" label={W.day} required>
          <Input type="date" defaultValue={today} max={today} />
        </FormField>
        {kind === "used" ? (
          <>
            <FormField name="account" label={W.category} required>
              <Select defaultValue={categories[0]?.id}>{options(categories)}</Select>
            </FormField>
            {usesLabels(labels) ? (
              <>
                {labels.projects.length > 0 ? (
                  <FormField name="project" label={words.labels.project}>
                    <Select defaultValue="">
                      <option value="">{words.labels.noProject}</option>
                      {options(labels.projects)}
                    </Select>
                  </FormField>
                ) : null}
                {labels.branches.length > 0 ? (
                  <FormField name="branch" label={words.labels.branch}>
                    <Select defaultValue="">
                      <option value="">{words.labels.noBranch}</option>
                      {options(labels.branches)}
                    </Select>
                  </FormField>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
        {before ? (
          <fieldset className="sm:col-span-2">
            <legend className="font-medium">{W.from}</legend>
            <p className="text-sm text-muted">{W.fromAbout}</p>
            {START_FROM.map((from) => (
              <label key={from} className="flex min-h-11 items-center gap-2.5">
                <input
                  type="radio"
                  name="from"
                  value={from}
                  className="size-5 shrink-0 accent-primary"
                />
                {W.froms[from]}
              </label>
            ))}
            <FieldError name="from" />
          </fieldset>
        ) : null}
        <GoodsLines
          lines={lines}
          onChange={setLines}
          goods={goods}
          price={before ? { label: W.cost(currency), of: W.costOf } : null}
        />
        {before ? (
          <p className="flex items-baseline justify-between gap-4 font-semibold sm:col-span-2">
            <span>{words.stock.total}</span>
            <span role="status" className="font-display text-[22px] font-bold tabular-nums">
              {show.money(total, currency)}
            </span>
          </p>
        ) : null}
        <FormField name="note" label={W.note} className="sm:col-span-2">
          <Textarea rows={2} maxLength={1000} />
        </FormField>
        <div className="sm:col-span-2">
          <FieldError name="lines" />
          <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
            {W.save}
          </SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
