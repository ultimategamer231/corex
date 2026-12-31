"use client";

import { Input } from "@corex/ui/components/input";
import { useState } from "react";
import { FormField } from "@/components/action-form";
import { FieldError } from "@/components/money/fields";
import { words } from "@/words";

const W = words.stock.onForm;

/** Whether an item is counted, and when it is time to order it. */
export function StockFields({
  tracked,
  unit,
  low,
}: {
  tracked: boolean;
  unit: string;
  low: string;
}) {
  const [on, setOn] = useState(tracked);
  return (
    <div className="mt-5 border-t border-border pt-3">
      <input type="hidden" name="stock" value={tracked ? "yes" : "start"} />
      <label className="flex min-h-11 items-center gap-3 font-medium">
        <input
          type="checkbox"
          name="tracked"
          checked={on}
          onChange={(e) => setOn(e.target.checked)}
          aria-describedby="tracked-hint"
          className="size-5 shrink-0 accent-primary"
        />
        {W.tracked}
      </label>
      <p id="tracked-hint" className="pl-8 text-sm text-muted">
        {W.trackedHint}
      </p>
      <FieldError name="tracked" />
      {on ? (
        <div className="mt-4 grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <FormField name="unit" label={W.unit} hint={W.unitHint}>
            <Input maxLength={20} autoComplete="off" defaultValue={unit} />
          </FormField>
          <FormField name="low" label={W.low} hint={W.lowHint}>
            <Input inputMode="decimal" maxLength={16} autoComplete="off" defaultValue={low} />
          </FormField>
        </div>
      ) : null}
    </div>
  );
}
