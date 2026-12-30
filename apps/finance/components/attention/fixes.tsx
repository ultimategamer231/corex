"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { FormField, useFormResult } from "@/components/action-form";
import { type Choice, options } from "@/components/money/options";
import { type Fix, fixFor } from "@/lib/attention";
import type { WorkKind } from "@/lib/books/work";
import { words } from "@/words";

const W = words.attention;
const TICKS: Record<Fix, [label: string, about?: string]> = {
  renumber: [W.renumber, W.renumberAbout],
  total: [W.otherTotal, W.otherTotalAbout],
  sure: [W.another],
};

/** What can be corrected. Another try can find another reason, so its answer is asked then. */
export function Fixes({
  kind,
  problem,
  date,
  due,
  number,
  account,
  places,
  out,
}: {
  kind: WorkKind;
  problem: string;
  date: string;
  due: string;
  number: string;
  account: string;
  places: Choice[];
  out: boolean;
}) {
  const { status, message } = useFormResult();
  const fix = fixFor(status === "error" && message ? message : problem);
  if (kind === "contact") return null;
  return (
    <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <FormField name="date" label={W.date} required>
        <Input type="date" defaultValue={date} />
      </FormField>
      {kind === "invoice" || kind === "bill" ? (
        <FormField name="due" label={W.due}>
          <Input type="date" defaultValue={due} />
        </FormField>
      ) : null}
      {kind === "bill" ? (
        <FormField name="number" label={W.otherNumber}>
          <Input defaultValue={number} maxLength={60} autoComplete="off" />
        </FormField>
      ) : null}
      {(kind === "money" || kind === "payment") && places.length > 0 ? (
        <FormField name="account" label={W.place[out ? "out" : "in"]}>
          <Select defaultValue={account}>{options(places)}</Select>
        </FormField>
      ) : null}
      {fix ? (
        <label className="flex min-h-11 items-start gap-3 rounded-lg border border-border-strong bg-surface p-3.5 sm:col-span-2">
          <input
            key={fix}
            type="checkbox"
            name={fix}
            className="mt-0.5 size-5 shrink-0 accent-primary"
          />
          <span>
            <span className="font-semibold">{TICKS[fix][0]}</span>
            {TICKS[fix][1] ? (
              <span className="block text-[15px] text-muted">{TICKS[fix][1]}</span>
            ) : null}
          </span>
        </label>
      ) : null}
    </div>
  );
}
