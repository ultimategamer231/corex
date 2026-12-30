"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { FormField } from "@/components/action-form";
import { CARD } from "@/components/card";
import { minorOf } from "@/lib/amounts";
import type { Show } from "@/lib/show";
import { words } from "@/words";
import { FieldError } from "./fields";
import { type Choice, options } from "./options";

const W = words.money;
export type Part = { key: number; account: string; amount: string };
type Props = {
  categories: readonly Choice[];
  parts: Part[];
  onChange: (parts: Part[]) => void;
  /** The whole amount as typed. */
  total: string;
  currency: string;
  country: string;
  show: Show;
};

/** What the money was for: one thing, or parts that make the whole amount. */
export function Parts({ categories, parts, onChange, total, currency, country, show }: Props) {
  const [next, setNext] = useState(parts.length);
  const minor = (typed: string) => minorOf(typed, currency, country) ?? 0;
  const add = (first?: Part[]) => {
    setNext(next + 1);
    onChange([...(first ?? parts), { key: next, account: "", amount: "" }]);
  };
  const [only] = parts;
  if (parts.length === 1 && only)
    return (
      <div>
        <FormField name="category_id" label={W.forWhat} required>
          <Select
            value={only.account}
            onChange={(e) => onChange([{ ...only, account: e.target.value }])}
          >
            <option value="">{W.choose}</option>
            {options(categories)}
          </Select>
        </FormField>
        <button
          type="button"
          onClick={() => add([{ ...only, amount: total }])}
          className="mt-1 inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline"
        >
          <Plus className="size-[18px]" aria-hidden="true" />
          {W.split}
        </button>
      </div>
    );

  const put = (key: number, change: Partial<Part>) =>
    onChange(parts.map((p) => (p.key === key ? { ...p, ...change } : p)));
  const left = minor(total) - parts.reduce((sum, p) => sum + minor(p.amount), 0);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 font-semibold">{W.forWhat}</legend>
      <input
        type="hidden"
        name="parts"
        value={JSON.stringify(parts.map(({ account, amount }) => ({ account, amount })))}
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
      {left === 0 && parts.every((p) => p.account) ? null : <FieldError name="parts" />}
    </fieldset>
  );
}
