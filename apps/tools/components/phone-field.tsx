"use client";

import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import type { ReactNode } from "react";
import { countries } from "@/lib/phone";

/** A country and a number, as people write it at home. */
export function PhoneField({
  label,
  country,
  number,
  onCountry,
  onNumber,
  onBlur,
  error,
  hint,
}: {
  label: ReactNode;
  country: string;
  number: string;
  onCountry: (code: string) => void;
  onNumber: (number: string) => void;
  onBlur?: () => void;
  error?: string | null;
  hint?: ReactNode;
}) {
  return (
    <Field name="number" label={label} error={error} hint={hint}>
      <div className="flex">
        <select
          aria-label="Country"
          value={country}
          onChange={(event) => onCountry(event.target.value)}
          className="min-h-12 max-w-[46%] shrink-0 rounded-l-lg border border-border-strong bg-surface px-2 text-base font-semibold text-ink focus-visible:relative focus-visible:z-10 disabled:opacity-60"
        >
          {countries.map(({ code, name }) => (
            <option key={name} value={code}>
              +{code} {name}
            </option>
          ))}
        </select>
        <Input
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          maxLength={30}
          value={number}
          onChange={(event) => onNumber(event.target.value)}
          onBlur={onBlur}
          className="-ml-px min-h-12 rounded-l-none"
        />
      </div>
    </Field>
  );
}
