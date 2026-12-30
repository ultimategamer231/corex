"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { payDues } from "@/app/(app)/payroll/salary-actions";
import { FormField } from "@/components/action-form";
import { AmountField, type MoneyPlace, PlaceOptions, RateInput } from "@/components/money/fields";
import { DialogForm } from "@/components/settings/dialog-form";
import { words } from "@/words";

const W = words.payroll;

export type OtherDue = {
  id: string;
  /** In the smallest unit; below zero when it comes off. */
  open: number;
  name: string;
  /** The same as people read it. */
  text: string;
};

/** Money to the tax office, to social security or to a pension (FIN-51). */
export function PayDue(props: {
  id: string;
  due: string;
  name: string;
  open: number;
  currency: string;
  /** How many of the smallest unit one is: 100 for cents. */
  unit: number;
  decimal: string;
  others: OtherDue[];
  places: MoneyPlace[];
  main: string;
  today: string;
}) {
  return (
    <DialogForm action={payDues} button={W.duePay} look="accent" title={W.duePayTitle(props.name)}>
      <Fields {...props} />
    </DialogForm>
  );
}

function Fields({
  id,
  due,
  open,
  currency,
  unit,
  decimal,
  others,
  places,
  main,
  today,
}: React.ComponentProps<typeof PayDue>) {
  const text = (minor: number) =>
    unit === 1
      ? String(minor)
      : (minor / unit).toFixed(String(unit).length - 1).replace(".", decimal);
  const usual = places.find((p) => p.currency === currency) ?? places[0];
  const [place, setPlace] = useState(usual?.id ?? "");
  // What comes off is taken off unless somebody says no.
  const [also, setAlso] = useState(() => others.filter((o) => o.open < 0).map((o) => o.id));
  const whole = (ids: string[]) =>
    open + others.reduce((sum, o) => sum + (ids.includes(o.id) ? o.open : 0), 0);
  const [amount, setAmount] = useState(usual?.currency === currency ? text(whole(also)) : "");
  const [settled, setSettled] = useState(text(whole(also)));
  const paid = places.find((p) => p.id === place)?.currency ?? currency;
  const choose = (ids: string[]) => {
    setAlso(ids);
    setSettled(text(whole(ids)));
    if (paid === currency) setAmount(text(whole(ids)));
  };
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="due" value={due} />
      <input type="hidden" name="currency" value={currency} />
      {others.length > 0 ? (
        <fieldset className="min-w-0">
          <legend className="mb-1 text-sm font-medium">{W.dueAlso}</legend>
          <ul className="max-h-56 overflow-y-auto">
            {others.map((o) => (
              <li key={o.id}>
                <label className="flex min-h-11 items-center gap-3 py-1">
                  <input
                    type="checkbox"
                    name={`with_${o.id}`}
                    value={o.open}
                    checked={also.includes(o.id)}
                    onChange={(e) =>
                      choose(
                        e.target.checked ? [...also, o.id] : also.filter((other) => other !== o.id),
                      )
                    }
                    className="size-5 shrink-0 accent-primary"
                  />
                  <span className="min-w-0 flex-1">{o.name}</span>
                  <span className="tabular-nums">{o.open < 0 ? W.dueOff(o.text) : o.text}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}
      <FormField name="account_id" label={W.giveFrom} required>
        <Select
          value={place}
          onChange={(e) => {
            setPlace(e.target.value);
            const next = places.find((p) => p.id === e.target.value)?.currency;
            if (next !== paid) setAmount(next === currency ? text(whole(also)) : "");
          }}
        >
          <PlaceOptions places={places} />
        </Select>
      </FormField>
      <AmountField currency={paid} value={amount} onChange={setAmount} />
      {paid === currency ? null : (
        <FormField name="settled" label={W.dueSettles(currency)} required>
          <Input
            inputMode="decimal"
            autoComplete="off"
            value={settled}
            onChange={(e) => setSettled(e.target.value)}
          />
        </FormField>
      )}
      <RateInput key={paid} main={main} currency={paid} />
      <FormField name="date" label={W.payDate} required>
        <Input type="date" defaultValue={today} max={today} />
      </FormField>
      <FormField name="reference" label={words.taxes.payReference}>
        <Input maxLength={120} autoComplete="off" />
      </FormField>
    </>
  );
}
