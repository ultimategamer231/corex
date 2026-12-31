"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { FormField } from "@/components/action-form";
import { AmountField, type MoneyPlace, PlaceOptions, RateInput } from "@/components/money/fields";
import { words } from "@/words";

const W = words.grants;

/** What goes back to the donor, and from which account. */
export function BackForm({
  id,
  grant,
  places,
  usual,
  main,
  today,
}: {
  id: string;
  grant: string;
  places: MoneyPlace[];
  usual: string | null;
  main: string;
  today: string;
}) {
  const [account, setAccount] = useState(usual ?? "");
  const [amount, setAmount] = useState("");
  const currency = places.find((p) => p.id === account)?.currency ?? main;
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="grant" value={grant} />
      <FormField name="account" label={W.backFrom} required>
        <Select value={account} onChange={(e) => setAccount(e.target.value)}>
          <PlaceOptions places={places} />
        </Select>
      </FormField>
      <AmountField currency={currency} value={amount} onChange={setAmount} />
      <RateInput main={main} currency={currency} />
      <FormField name="date" label={words.money.date} required>
        <Input type="date" defaultValue={today} max={today} />
      </FormField>
      <FormField name="reference" label={words.money.reference}>
        <Input maxLength={80} autoComplete="off" />
      </FormField>
    </>
  );
}
