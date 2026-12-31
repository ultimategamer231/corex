"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { useState } from "react";
import { saveBudget } from "@/app/(app)/budgets/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CARD, CardHead } from "@/components/card";
import { useReads } from "@/components/reads";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { forInput, minorOf } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.budgets;
export type PlanMonth = {
  month: string;
  name: string;
  /** For a phone. */
  short: string;
  planned: string;
  /** What happened, for a month that has begun. */
  real: string | null;
};

/** The twelve months of one category, with a quick way to give each the same (FIN-101). */
export function YearForm({
  account,
  months,
  currency,
  country,
  realSum,
  change,
}: {
  account: string;
  months: PlanMonth[];
  currency: string;
  country: string;
  realSum: string;
  change: boolean;
}) {
  const [plan, setPlan] = useState(() => months.map((m) => m.planned));
  const [whole, setWhole] = useState("");
  const show = showFor(country);
  const amounts = plan.map((p) => (p.trim() === "" ? 0 : minorOf(p, currency, country)));
  const reads = useReads();
  const write = change && !reads;
  const even = () => {
    const minor = minorOf(whole, currency, country);
    if (minor === null) return;
    // The cents that are left over go to the first months.
    const part = Math.floor(minor / 12);
    const rest = minor - part * 12;
    setPlan(months.map((_m, i) => forInput(part + (i < rest ? 1 : 0), currency, country)));
  };
  const table = (
    <TableScroll label={W.month}>
      <Table>
        <thead>
          <tr>
            <Th>{W.month}</Th>
            <Th numeric>{`${W.planned}, ${currency}`}</Th>
            <Th numeric>{W.real}</Th>
          </tr>
        </thead>
        <tbody>
          {months.map((m, i) => (
            <tr key={m.month}>
              <Td>
                <span className="@md:hidden">{m.short}</span>
                <span className="@max-md:hidden">{m.name}</span>
              </Td>
              <Td numeric className="py-1.5">
                {write ? (
                  <Input
                    aria-label={`${W.planned}, ${m.name}`}
                    aria-invalid={amounts[i] === null}
                    inputMode="decimal"
                    maxLength={20}
                    autoComplete="off"
                    className="ml-auto w-27 px-2.5 text-right tabular-nums sm:w-40"
                    value={plan[i] ?? ""}
                    onChange={(e) =>
                      setPlan(plan.map((old, n) => (n === i ? e.target.value : old)))
                    }
                  />
                ) : (
                  m.planned || show.amount(0, currency)
                )}
              </Td>
              <Td numeric>{m.real}</Td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <Td>{W.sum}</Td>
            <Td numeric>
              {show.amount(
                amounts.reduce<number>((sum, a) => sum + (a ?? 0), 0),
                currency,
              )}
            </Td>
            <Td numeric>{realSum}</Td>
          </tr>
        </tfoot>
      </Table>
    </TableScroll>
  );
  if (!write) return table;
  return (
    <ActionForm action={saveBudget} className="gap-5">
      <input type="hidden" name="account" value={account} />
      <input
        type="hidden"
        name="months"
        value={JSON.stringify(months.map((m, i) => ({ month: m.month, amount: plan[i] ?? "" })))}
      />
      <div className={CARD}>
        <CardHead id="even" title={W.even} />
        <div className="flex flex-wrap items-end gap-3 px-4 pb-5 sm:px-6">
          <div className="flex w-52 max-w-full flex-col gap-1.5">
            <label htmlFor="whole" className="text-[15px] font-semibold">
              {W.evenAmount(currency)}
            </label>
            <Input
              id="whole"
              inputMode="decimal"
              maxLength={20}
              autoComplete="off"
              value={whole}
              onChange={(e) => setWhole(e.target.value)}
            />
          </div>
          <Button type="button" variant="secondary" onClick={even}>
            {W.evenUse}
          </Button>
        </div>
      </div>
      {table}
      <SubmitButton className="self-start" pendingLabel={words.buttons.saving}>
        {words.setup.save}
      </SubmitButton>
    </ActionForm>
  );
}
