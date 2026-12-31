"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { Plus, X } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import { taxOf } from "@corex/core/pricing";
import { FormField } from "@/components/action-form";
import { CARD } from "@/components/card";
import { minorOf } from "@/lib/amounts";
import type { Show } from "@/lib/show";
import { rateOn, type Tax, taxName } from "@/lib/tax-rates";
import { words } from "@/words";
import { FieldError } from "./fields";
import { type Labels, LabelsOfLine, withProject } from "@/components/labels/fields";
import { type Choice, options } from "./options";

const W = words.money;
export type Part = {
  key: number;
  account: string;
  amount: string;
  /** The tax inside the amount, and what the receipt says it is. */
  tax: string;
  taxAmount: string;
  project?: string | null;
  branch?: string | null;
};
type Props = {
  categories: readonly Choice[];
  /** Asked only in a business that has taxes. */
  taxes: readonly Tax[];
  labels: Labels;
  /** The day whose percentages count. */
  date: string;
  /** Whether a receipt can say another tax than the one worked out. */
  asWritten: boolean;
  parts: Part[];
  onChange: (parts: Part[]) => void;
  /** The whole amount as typed. */
  total: string;
  currency: string;
  country: string;
  show: Show;
};

/** What the money was for: one thing, or parts that make the whole amount. */
export function Parts({
  categories,
  taxes,
  labels,
  date,
  asWritten,
  parts,
  onChange,
  total,
  currency,
  country,
  show,
}: Props) {
  const [next, setNext] = useState(parts.length);
  const minor = (typed: string) => minorOf(typed, currency, country) ?? 0;
  const add = (first?: Part[]) => {
    setNext(next + 1);
    const { project, branch } = parts.at(-1) ?? {};
    onChange([
      ...(first ?? parts),
      { key: next, account: "", amount: "", tax: "", taxAmount: "", project, branch },
    ]);
  };
  const put = (key: number, change: Partial<Part>) =>
    onChange(parts.map((p) => (p.key === key ? { ...p, ...change } : p)));
  /** The tax of a part, with its fields beside or under it. */
  const taxOfPart = (part: Part, whole: number, n?: number) => {
    const rate = rateOn(
      taxes.find((t) => t.id === part.tax),
      date,
    );
    const inside = rate ? Number(taxOf(BigInt(whole), rate.percent, true)) : 0;
    return (
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        <TaxField name={n ? undefined : "tax"} label={n ? W.taxOfPart(n) : W.tax}>
          <Select
            value={part.tax}
            onChange={(e) => put(part.key, { tax: e.target.value, taxAmount: "" })}
          >
            <option value="">{W.noTax}</option>
            {taxes.map((t) => (
              <option key={t.id} value={t.id}>
                {taxName(t, date, show)}
              </option>
            ))}
          </Select>
        </TaxField>
        {rate && asWritten ? (
          <TaxField
            name={n ? undefined : "tax_amount"}
            label={n ? W.taxAsWrittenOf(n) : W.taxAsWritten}
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              value={part.taxAmount}
              placeholder={whole ? show.amount(inside, currency) : undefined}
              onChange={(e) => put(part.key, { taxAmount: e.target.value })}
              className="tabular-nums"
            />
          </TaxField>
        ) : rate && whole ? (
          <p className="self-end pb-2.5 text-[15px] text-muted">
            {W.taxInside(show.money(inside, currency))}
          </p>
        ) : null}
      </div>
    );
  };
  const [only] = parts;
  if (parts.length === 1 && only)
    return (
      <div className="grid gap-y-5">
        <FormField name="category_id" label={W.forWhat} required>
          <Select
            value={only.account}
            onChange={(e) => onChange([{ ...only, account: e.target.value }])}
          >
            <option value="">{W.choose}</option>
            {options(categories)}
          </Select>
        </FormField>
        {taxes.length > 0 ? taxOfPart(only, minor(total)) : null}
        <div className="grid gap-x-4 gap-y-5 empty:hidden sm:grid-cols-2">
          {(["project", "branch"] as const).map((key) => {
            const list = key === "project" ? labels.projects : labels.branches;
            return list.length === 0 ? null : (
              <FormField key={key} name={key} label={words.labels[key]}>
                <Select
                  value={only[key] ?? ""}
                  onChange={(e) => {
                    const id = e.target.value || null;
                    onChange([
                      key === "project" ? withProject(only, id, labels) : { ...only, branch: id },
                    ]);
                  }}
                >
                  <option value="">
                    {key === "project" ? words.labels.noProject : words.labels.noBranch}
                  </option>
                  {options(list)}
                </Select>
              </FormField>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => add([{ ...only, amount: total }])}
          className="-mt-4 inline-flex min-h-11 items-center gap-2 justify-self-start font-semibold text-primary hover:underline"
        >
          <Plus className="size-[18px]" aria-hidden="true" />
          {W.split}
        </button>
      </div>
    );

  const left = minor(total) - parts.reduce((sum, p) => sum + minor(p.amount), 0);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 font-semibold">{W.forWhat}</legend>
      <input
        type="hidden"
        name="parts"
        value={JSON.stringify(
          parts.map(({ account, amount, tax, taxAmount, project, branch }) => ({
            account,
            amount,
            ...(tax ? { tax, tax_amount: taxAmount } : {}),
            ...(project ? { project } : {}),
            ...(branch ? { branch } : {}),
          })),
        )}
      />
      <div className={cn(CARD, "overflow-hidden")}>
        <ul className="divide-y divide-border">
          {parts.map((part, i) => (
            <li
              key={part.key}
              className="grid grid-cols-[minmax(0,1fr)_2.75rem] gap-2 p-3 max-sm:*:first:col-span-2 sm:grid-cols-[minmax(0,1fr)_8.5rem_2.75rem]"
            >
              <Select
                aria-label={W.part(i + 1)}
                value={part.account}
                onChange={(e) => put(part.key, { account: e.target.value })}
              >
                <option value="">{W.choose}</option>
                {options(categories)}
              </Select>
              <Input
                aria-label={W.partAmount(i + 1)}
                inputMode="decimal"
                autoComplete="off"
                value={part.amount}
                onChange={(e) => put(part.key, { amount: e.target.value })}
                className="text-right tabular-nums"
              />
              <button
                type="button"
                aria-label={W.removePart(i + 1)}
                onClick={() => onChange(parts.filter((p) => p.key !== part.key))}
                className="grid size-11 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-ink"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
              {taxes.length > 0 ? (
                <div className="col-span-full">{taxOfPart(part, minor(part.amount), i + 1)}</div>
              ) : null}
              <div className="col-span-full grid gap-x-4 gap-y-2 empty:hidden sm:grid-cols-2">
                <LabelsOfLine
                  labels={labels}
                  line={part}
                  n={i + 1}
                  onChange={(change) => put(part.key, change)}
                />
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-x-4 border-t border-border bg-surface px-3 py-1.5">
          <button
            type="button"
            onClick={() => add()}
            className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline"
          >
            <Plus className="size-[18px]" aria-hidden="true" />
            {W.splitMore}
          </button>
          <p role="status" className="text-sm text-ink-soft">
            {left === 0
              ? W.splitDone
              : left > 0
                ? W.left(show.money(left, currency))
                : W.over(show.money(-left, currency))}
          </p>
        </div>
      </div>
      <FieldError name={left === 0 && parts.every((p) => p.account) ? "part_tax" : "parts"} />
    </fieldset>
  );
}

/** With a name it is a field of the form; in a list of parts, everything travels in one. */
function TaxField({
  name,
  label,
  children,
}: {
  name?: string;
  label: string;
  children: React.ReactElement;
}) {
  if (name)
    return (
      <FormField name={name} label={label}>
        {children}
      </FormField>
    );
  return (
    <label className="grid gap-1 text-sm text-muted">
      {label}
      <span className="text-base text-ink">{children}</span>
    </label>
  );
}
