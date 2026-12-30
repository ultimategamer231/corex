"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { payReturn } from "@/app/(app)/taxes/actions";
import { FormField } from "@/components/action-form";
import { AmountField, type MoneyPlace, PlaceOptions, RateInput } from "@/components/money/fields";
import { DialogForm } from "@/components/settings/dialog-form";
import { words } from "@/words";

const W = words.taxes;

/** Money to the tax office, or money it gives back (FIN-69). */
export function PayReturn({
  id,
  returnId,
  back,
  open,
  currency,
  places,
  main,
  today,
}: {
  id: string;
  returnId: string;
  /** The tax office pays. */
  back: boolean;
  /** What is open, as it is typed in this country. */
  open: string;
  currency: string;
  places: MoneyPlace[];
  main: string;
  today: string;
}) {
  const usual = places.find((p) => p.currency === currency) ?? places[0];
  const [place, setPlace] = useState(usual?.id ?? "");
  const [amount, setAmount] = useState(usual?.currency === currency ? open : "");
  const paid = places.find((p) => p.id === place)?.currency ?? currency;
  return (
    <DialogForm
      action={payReturn}
      button={back ? W.take : W.pay}
      look="accent"
      title={back ? W.takeTitle : W.payTitle}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="return_id" value={returnId} />
      <input type="hidden" name="currency" value={currency} />
      <FormField name="account_id" label={back ? W.paidInto : W.payFrom} required>
        <Select
          value={place}
          onChange={(e) => {
            setPlace(e.target.value);
            const next = places.find((p) => p.id === e.target.value)?.currency;
            if (next !== paid) setAmount(next === currency ? open : "");
          }}
        >
          <PlaceOptions places={places} />
        </Select>
      </FormField>
      <AmountField label={W.payAmount} currency={paid} value={amount} onChange={setAmount} />
      {paid === currency ? null : (
        <FormField name="settled" label={W.settles(currency)} required>
          <Input inputMode="decimal" autoComplete="off" defaultValue={open} />
        </FormField>
      )}
      <RateInput key={paid} main={main} currency={paid} />
      <FormField name="date" label={W.payDay} required>
        <Input type="date" defaultValue={today} max={today} />
      </FormField>
      <FormField name="reference" label={W.payReference}>
        <Input maxLength={120} autoComplete="off" />
      </FormField>
    </DialogForm>
  );
}
