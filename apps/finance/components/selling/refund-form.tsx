"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { refundCustomer } from "@/app/(app)/invoices/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { AmountField, type MoneyPlace, PlaceOptions, RateInput } from "@/components/money/fields";
import { options } from "@/components/money/options";
import { words } from "@/words";
import { METHODS } from "./methods";

const W = words.selling;

/** Gives credit of a customer back in money (FIN-21). */
export function RefundForm({
  id,
  credit,
  currency,
  amount: first,
  places,
  main,
  today,
}: {
  id: string;
  credit: string;
  currency: string;
  amount: string;
  /** Only those in the currency of the credit. */
  places: MoneyPlace[];
  main: string;
  today: string;
}) {
  const [amount, setAmount] = useState(first);
  return (
    <ActionForm
      action={refundCustomer}
      resetOnSuccess={false}
      aria-label={W.refund.title}
      className={`${CARD} max-w-2xl p-4 sm:p-6`}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="credit" value={credit} />
      <input type="hidden" name="currency" value={currency} />
      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <AmountField
            label={W.refund.amount}
            currency={currency}
            value={amount}
            onChange={setAmount}
          />
        </div>
        <FormField name="account_id" label={W.refund.account} required>
          <Select defaultValue={places[0]?.id}>
            <PlaceOptions places={places} />
          </Select>
        </FormField>
        <FormField name="method" label={W.refund.method} required>
          <Select defaultValue="">
            <option value="">{words.money.choose}</option>
            {options(METHODS)}
          </Select>
        </FormField>
        <FormField name="date" label={W.pay.date} required>
          <Input type="date" defaultValue={today} max={today} />
        </FormField>
        <FormField name="reference" label={W.pay.reference}>
          <Input maxLength={120} autoComplete="off" />
        </FormField>
        <RateInput main={main} currency={currency} />
      </div>
      <div className="mt-5">
        <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
          {W.refund.save}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
