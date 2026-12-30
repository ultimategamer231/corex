"use client";

import { Input } from "@corex/ui/components/input";
import type * as React from "react";
import { createContext, use, useState } from "react";
import { FormField } from "@/components/action-form";
import { isFar, type KnownRate, rateFrom, RATE_CHECK } from "@/lib/rates";
import { words } from "@/words";

const W = words.money;
const Known = createContext<readonly KnownRate[]>([]);

/** The latest rate of each currency, for every form of the app. */
export function KnownRates({
  rates,
  children,
}: {
  rates: readonly KnownRate[];
  children: React.ReactNode;
}) {
  return <Known value={rates}>{children}</Known>;
}

/**
 * An exchange rate. One that is far from the latest one, for example typed the wrong way
 * round, asks "Is this right?" and the form is not saved before somebody says yes.
 */
export function RateField({
  name,
  label,
  hint,
  currency,
  divides,
  value: first = "",
  required = false,
}: {
  name: string;
  label: string;
  /** Without it, the hint says which rate counts when this stays empty. */
  hint?: string;
  currency: string;
  divides: boolean;
  value?: string;
  required?: boolean;
}) {
  const latest = rateFrom(
    use(Known).find((k) => k.currency === currency),
    divides,
  );
  const [value, setValue] = useState(first);
  // Yes counts for this rate of this currency, and not for the next one typed.
  const asked = `${currency} ${divides} ${value}`;
  const [yes, setYes] = useState<string | null>(null);
  const sure = yes === asked;
  const far = latest !== null && isFar(value, latest);
  return (
    <div className="flex flex-col gap-2">
      <FormField
        name={name}
        label={label}
        hint={hint ?? (latest ? W.rateHintKnown(String(latest)) : W.rateHint)}
        required={required}
      >
        <Input
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </FormField>
      {far ? (
        <div className="border-wait-edge rounded-[9px] border bg-warning-subtle px-3 py-1 text-warning">
          <input type="hidden" name={RATE_CHECK} value={sure ? "sure" : "ask"} />
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
            <input
              type="checkbox"
              checked={sure}
              onChange={(e) => setYes(e.target.checked ? asked : null)}
              className="size-5 shrink-0 accent-primary"
            />
            {W.rateFar(String(latest))}
          </label>
        </div>
      ) : null}
    </div>
  );
}
