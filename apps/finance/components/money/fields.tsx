"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import type * as React from "react";
import { FormField, useFormResult } from "@/components/action-form";
import { rateQuestion } from "@/lib/rates";
import { words } from "@/words";

const W = words.money;
export type Choice = { id: string; name: string };
export type MoneyPlace = Choice & {
  currency: string;
  /** Held by somebody of the staff. */
  staff: boolean;
};

export const options = (list: readonly Choice[]) =>
  list.map((o) => (
    <option key={o.id} value={o.id}>
      {o.name}
    </option>
  ));

/** Cash boxes and banks, with their currency; what staff hold stands apart. */
export function PlaceOptions({ places }: { places: readonly MoneyPlace[] }) {
  const own = places.filter((p) => !p.staff);
  const staff = places.filter((p) => p.staff);
  const list = (some: MoneyPlace[]) =>
    options(some.map((p) => ({ id: p.id, name: `${p.name} (${p.currency})` })));
  return (
    <>
      <option value="">{W.choose}</option>
      {staff.length === 0 ? (
        list(own)
      ) : (
        <>
          <optgroup label={words.menu.pages.accounts}>{list(own)}</optgroup>
          <optgroup label={W.withStaff}>{list(staff)}</optgroup>
        </>
      )}
    </>
  );
}

/** The amount, large, with the currency of the chosen account in front of it. */
export function AmountField({
  name = "amount",
  label = W.amount,
  currency,
  value,
  onChange,
  hint,
  required = true,
}: {
  name?: string;
  label?: string;
  currency: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  required?: boolean;
}) {
  return (
    <FormField name={name} label={label} required={required} hint={hint}>
      <WithCurrency currency={currency}>
        <AmountInput value={value} onChange={onChange} />
      </WithCurrency>
    </FormField>
  );
}
function WithCurrency({ currency, children }: { currency: string; children: React.ReactNode }) {
  return (
    <div className="relative">
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 grid w-16 place-items-center border-r border-border-strong font-semibold text-ink-soft"
      >
        {currency}
      </span>
      {children}
    </div>
  );
}
function AmountInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Input
      inputMode="decimal"
      autoComplete="off"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="min-h-14 pl-20 font-display text-2xl font-bold tabular-nums"
    />
  );
}

/** Asked only when the money is not in the main currency, the way people say this rate. */
export function RateInput({
  main,
  currency,
  value,
}: {
  main: string;
  currency: string;
  value?: { rate: string; divides: boolean };
}) {
  if (currency === main || currency === "") return null;
  const { divides } = value ?? rateQuestion(main, currency);
  return (
    <div>
      <input type="hidden" name="fx_divides" value={String(divides)} />
      <FormField
        name="fx_rate"
        label={divides ? W.rate(currency, main) : W.rate(main, currency)}
        hint={W.rateHint}
      >
        <Input inputMode="decimal" autoComplete="off" defaultValue={value?.rate} />
      </FormField>
    </div>
  );
}

/** Somebody from the list, or somebody new by name. */
export function PersonField({
  name,
  nameField,
  label,
  nameLabel,
  none,
  people,
  value,
  onChange,
  required = false,
}: {
  name: string;
  nameField: string;
  label: string;
  nameLabel: string;
  /** What the empty choice says. */
  none: string;
  people: readonly Choice[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <div className={cn("grid gap-4", value === "new" && "sm:col-span-2 sm:grid-cols-2")}>
      <FormField name={name} label={label} required={required}>
        <Select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{none}</option>
          <option value="new">{W.someoneNew}</option>
          {options(people)}
        </Select>
      </FormField>
      {value === "new" ? (
        <FormField name={nameField} label={nameLabel} required>
          <Input maxLength={80} autoComplete="off" />
        </FormField>
      ) : null}
    </div>
  );
}

/** A message about something that is not one field: the parts of a split amount. */
export function FieldError({ name }: { name: string }) {
  const { fieldErrors } = useFormResult();
  const message = fieldErrors?.[name];
  return message ? <p className="text-sm font-medium text-danger">{message}</p> : null;
}
