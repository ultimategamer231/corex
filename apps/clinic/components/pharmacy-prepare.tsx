"use client";

import { money } from "@corex/product/format";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { prepareMedicines } from "@/app/(app)/pharmacy/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";

export type PrepareLine = {
  id: string;
  medicine: string;
  use: string;
  note: string | null;
  /** The medicine on the shelf with the same name. */
  match: string | null;
  quantity: number | null;
};
export type StockChoice = {
  id: string;
  name: string;
  /** "24 tablets left". */
  left: string;
  price_minor: number | null;
  currency: string | null;
};

/** What the patient gets for each line, how many, and what it costs. */
export function PharmacyPrepare({
  lines,
  choices,
  allergies,
}: {
  lines: PrepareLine[];
  choices: StockChoice[];
  allergies: boolean;
}) {
  const byId = new Map(choices.map((c) => [c.id, c]));
  const [picked, setPicked] = useState(() =>
    Object.fromEntries(
      lines.map((l) => [l.id, { choice: l.match ?? "", quantity: String(l.quantity ?? "") }]),
    ),
  );
  const change = (id: string, to: { choice?: string; quantity?: string }) =>
    setPicked((all) => ({ ...all, [id]: { choice: "", quantity: "", ...all[id], ...to } }));
  const totals = new Map<string, number>();
  for (const l of lines) {
    const mine = picked[l.id];
    const m = byId.get(mine?.choice ?? "");
    const count = Number(mine?.quantity);
    if (m?.currency && m.price_minor !== null && Number.isInteger(count) && count > 0)
      totals.set(m.currency, (totals.get(m.currency) ?? 0) + Number(m.price_minor) * count);
  }
  return (
    <ActionForm action={prepareMedicines} aria-label="Prepare the medicines">
      {lines.map((l, i) => {
        const choice = picked[l.id]?.choice ?? "";
        const stock = byId.get(choice);
        return (
          <fieldset key={l.id} className="flex flex-col gap-3 border-b border-border pb-4">
            <legend className="float-left font-semibold">{l.medicine}</legend>
            <p className="clear-both -mt-3 text-[15px] text-ink-soft">{l.use}</p>
            {l.note ? <p className="-mt-2 text-sm text-muted">{l.note}</p> : null}
            <input type="hidden" name={`item_${i}`} value={l.id} />
            <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
              <FormField
                name={`medicine_${i}`}
                label="Give"
                required
                hint={
                  stock
                    ? stock.price_minor === null
                      ? "No price yet. The Admin sets it."
                      : stock.left
                    : undefined
                }
              >
                <Select value={choice} onChange={(e) => change(l.id, { choice: e.target.value })}>
                  <option value="">Choose from the stock</option>
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  <option value="elsewhere">Buys it elsewhere</option>
                  <option value="later">Not now</option>
                </Select>
              </FormField>
              {choice === "elsewhere" || choice === "later" ? null : (
                <FormField name={`quantity_${i}`} label="How many" required>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={10_000}
                    value={picked[l.id]?.quantity ?? ""}
                    onChange={(e) => change(l.id, { quantity: e.target.value })}
                  />
                </FormField>
              )}
            </div>
          </fieldset>
        );
      })}
      <p aria-live="polite" className="flex justify-between font-bold">
        <span>To pay</span>
        <span className="tabular-nums">
          {[...totals].map(([currency, total]) => money(total, currency)).join(" and ") || "-"}
        </span>
      </p>
      {allergies ? (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 self-start">
          <input type="checkbox" name="allergies_seen" className="size-5 shrink-0 accent-primary" />
          <span className="font-semibold">I checked the allergies for these medicines</span>
        </label>
      ) : null}
      <SubmitButton className="w-full" size="lg">
        Prepare
      </SubmitButton>
    </ActionForm>
  );
}
