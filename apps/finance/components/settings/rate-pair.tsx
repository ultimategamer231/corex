"use client";

import { Select } from "@corex/ui/components/select";
import type * as React from "react";
import { useState } from "react";
import { FormField } from "@/components/action-form";
import { RateField } from "@/components/money/rate-field";
import { words } from "@/words";

const C = words.setup.currencies;

/** One of this currency is worth so many of that one. */
export function RatePair({
  main,
  other,
  children,
}: {
  main: string;
  other: string;
  /** The currencies to choose from. */
  children: React.ReactNode;
}) {
  const [from, setFrom] = useState(main);
  const [to, setTo] = useState(other);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <FormField name="from_currency" label={C.one} required>
        <Select value={from} onChange={(e) => setFrom(e.target.value)}>
          {children}
        </Select>
      </FormField>
      <RateField
        name="rate"
        label={C.equals}
        hint=""
        currency={from === main ? to : from}
        divides={from === main}
        required
      />
      <FormField name="to_currency" label={C.of} required>
        <Select value={to} onChange={(e) => setTo(e.target.value)}>
          {children}
        </Select>
      </FormField>
    </div>
  );
}
