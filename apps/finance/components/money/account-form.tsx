"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { createAccount } from "@/app/(app)/accounts/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { words } from "@/words";
import { RateInput } from "./fields";

const W = words.accounts;

export function AccountForm({
  id,
  main,
  currencies,
  today,
}: {
  id: string;
  main: string;
  currencies: string[];
  today: string;
}) {
  const [currency, setCurrency] = useState(main);
  return (
    <ActionForm action={createAccount} resetOnSuccess={false} aria-label={W.add}>
      <input type="hidden" name="id" value={id} />
      <div className={`${CARD} grid max-w-3xl gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6`}>
        <FormField name="name" label={W.name} hint={W.nameHint} required className="sm:col-span-2">
          <Input maxLength={80} autoComplete="off" />
        </FormField>
        <FormField name="type" label={W.kind} required>
          <Select defaultValue="">
            <option value="">{W.choose}</option>
            {Object.entries(W.kinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField name="currency" label={W.currency} required>
          <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </FormField>
        <FormField name="opening_balance" label={W.opening} hint={W.openingHint}>
          <Input inputMode="decimal" autoComplete="off" defaultValue="0" />
        </FormField>
        <FormField name="opened_on" label={W.openedOn} required>
          <Input type="date" defaultValue={today} max={today} />
        </FormField>
        <RateInput key={currency} main={main} currency={currency} />
        <div className="sm:col-span-2">
          <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
            {W.add}
          </SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
