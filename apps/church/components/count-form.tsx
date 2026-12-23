"use client";

import type { Currency } from "@corex/core/money";
import { money } from "@corex/product/format";
import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { useId, useState } from "react";
import { submitCount } from "@/app/(app)/giving/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CURRENCY_NAME, type GivingType, lineKey, type Lines, sumLines, typed } from "@/lib/giving";
import { countedLines } from "@/lib/giving-form";

/** Three columns fit on a small phone. */
const NARROW = "max-sm:px-2.5 max-sm:text-sm";
const AMOUNT = cn(NARROW, "text-right tabular-nums");

/** What was counted, each currency in a column of its own (CHU-07). */
export function CountTable({
  label,
  lines,
  types,
  currencies,
  corrected,
}: {
  label: string;
  lines: Lines;
  types: GivingType[];
  currencies: Currency[];
  /** The same day after its approved corrections, when there are any. */
  corrected?: Lines;
}) {
  const shown = types.filter((t) => currencies.some((c) => lines[lineKey(t.id, c)]));
  return (
    <TableScroll label={label}>
      <Table>
        <thead>
          <tr>
            <Th className={NARROW}>Type</Th>
            {currencies.map((c) => (
              <Th key={c} className={AMOUNT}>
                {CURRENCY_NAME[c]}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((t) => (
            <tr key={t.id}>
              <Td className={NARROW}>{t.name}</Td>
              {currencies.map((c) => (
                <Td key={c} className={AMOUNT}>
                  {money(lines[lineKey(t.id, c)] ?? 0, c)}
                </Td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <TotalRow label="Counted" lines={lines} currencies={currencies} />
          {corrected ? (
            <TotalRow label="After corrections" lines={corrected} currencies={currencies} />
          ) : null}
        </tfoot>
      </Table>
    </TableScroll>
  );
}

function TotalRow({
  label,
  lines,
  currencies,
}: {
  label: string;
  lines: Lines;
  currencies: Currency[];
}) {
  return (
    <tr className="bg-surface-muted font-bold">
      <Td className={NARROW}>{label}</Td>
      {currencies.map((c) => (
        <Td key={c} className={AMOUNT}>
          {money(sumLines(lines, c), c)}
        </Td>
      ))}
    </tr>
  );
}

/**
 * One person's own count. It starts empty, or with what the same person sent before, and
 * never shows anything of the other person's count (CHU-08).
 */
export function CountForm({
  day,
  mine,
  types,
  currencies,
}: {
  day: string;
  mine: Lines | null;
  types: GivingType[];
  currencies: Currency[];
}) {
  const id = useId();
  const [open, setOpen] = useState(mine === null);
  const [lines, setLines] = useState<Lines>(mine ?? {});
  if (!open)
    return (
      <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
        Change my count
      </Button>
    );
  return (
    <ActionForm
      action={submitCount}
      resetOnSuccess={false}
      onSuccess={() => setOpen(false)}
      aria-label="My count"
      className="gap-5"
    >
      <input type="hidden" name="day" value={day} />
      <div
        onChange={(event) => {
          const form = event.currentTarget.closest("form");
          if (form) setLines(countedLines(new FormData(form)).lines);
        }}
        className="flex flex-col divide-y divide-border-subtle"
      >
        {types.map((t) => (
          <fieldset
            key={t.id}
            className="grid grid-cols-2 items-end gap-x-3 gap-y-1.5 py-3 first:pt-0 sm:grid-cols-[minmax(0,1fr)_10rem_10rem] sm:items-center"
          >
            <legend className="col-span-2 float-left text-[15px] font-semibold sm:col-span-1">
              {t.name}
            </legend>
            {currencies.map((c) => (
              <div key={c} className="min-w-0">
                <label htmlFor={`${id}-${t.id}-${c}`} className="text-sm text-ink-soft">
                  {CURRENCY_NAME[c]}
                </label>
                <Input
                  id={`${id}-${t.id}-${c}`}
                  name={`count:${lineKey(t.id, c)}`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  defaultValue={mine?.[lineKey(t.id, c)] ? typed(mine[lineKey(t.id, c)] ?? 0) : ""}
                  className="text-right tabular-nums"
                />
              </div>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="font-semibold tabular-nums">
          {currencies.map((c) => money(sumLines(lines, c), c)).join(" and ")}
        </p>
        <div className="flex flex-wrap gap-2">
          {mine ? (
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          ) : null}
          <SubmitButton>Save my count</SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
