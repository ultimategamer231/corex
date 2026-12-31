"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { payKeptTax } from "@/app/(app)/settings/kept-actions";
import { FormField } from "@/components/action-form";
import { AmountField, type MoneyPlace, PlaceOptions, RateInput } from "@/components/money/fields";
import { DialogForm } from "@/components/settings/dialog-form";
import { words } from "@/words";

const W = words.kept;
type Props = {
  id: string;
  /** The parts that are paid with it, as the page showed them. */
  lines: string[];
  title: string;
  /** What is handed over, as people read it. */
  sum: string;
  currency: string;
  places: MoneyPlace[];
  main: string;
  today: string;
};

/** The payment to the tax office: all of one list at once (FIN-99). */
export function HandOver(props: Props) {
  return (
    <DialogForm
      action={payKeptTax}
      button={W.pay}
      look="accent"
      title={props.title}
      about={W.payAbout}
      save={W.pay}
      saving={W.paying}
    >
      <Fields {...props} />
    </DialogForm>
  );
}

function Fields({ id, lines, sum, currency, places, main, today }: Props) {
  const usual = places.find((p) => p.currency === currency) ?? places[0];
  const [place, setPlace] = useState(usual?.id ?? "");
  const [amount, setAmount] = useState("");
  const paid = places.find((p) => p.id === place)?.currency ?? currency;
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <p className="font-display text-[28px] leading-tight font-bold tabular-nums">{sum}</p>
      <FormField name="account_id" label={W.payFrom} required>
        <Select value={place} onChange={(e) => setPlace(e.target.value)}>
          <PlaceOptions places={places} />
        </Select>
      </FormField>
      {paid === currency ? null : (
        <AmountField currency={paid} value={amount} onChange={setAmount} />
      )}
      <RateInput key={paid} main={main} currency={paid} />
      <FormField name="date" label={W.payDate} required>
        <Input type="date" defaultValue={today} max={today} />
      </FormField>
      <FormField name="reference" label={W.payReference}>
        <Input maxLength={120} autoComplete="off" />
      </FormField>
    </>
  );
}
