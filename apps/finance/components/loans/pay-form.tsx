"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { useMemo, useState } from "react";
import { payLoan } from "@/app/(app)/loans/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { AmountField, type MoneyPlace, PlaceOptions, RateInput } from "@/components/money/fields";
import { forInput, minorOf, priceOf } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import { PurposeField } from "@/components/money/purpose-field";
import { words } from "@/words";

const W = words.loans;

/** One payment: how much, and what of it is interest (FIN-56). */
export function PayForm({
  id,
  loan,
  places,
  usual,
  today,
  main,
  country,
}: {
  id: string;
  loan: {
    id: string;
    currency: string;
    left: number;
    /** What is due next, and the interest in it. */
    due: number;
    interest: number;
    /** Whether more than one payment is left, so an extra one changes the plan. */
    more: boolean;
    first: string;
  };
  places: MoneyPlace[];
  usual: string;
  today: string;
  main: string;
  country: string;
}) {
  const show = useMemo(() => showFor(country), [country]);
  const text = (minor: number) => forInput(minor, loan.currency, country);
  const [account, setAccount] = useState(usual);
  const [amount, setAmount] = useState(text(loan.due));
  const [interest, setInterest] = useState(text(loan.interest));
  const currency = places.find((p) => p.id === account)?.currency ?? loan.currency;
  const other = currency !== loan.currency;
  const paid = minorOf(amount, loan.currency, country);
  const ofIt = priceOf(interest || "0", loan.currency, country);
  const part = paid !== null && ofIt !== null ? paid - ofIt : null;
  const fits = part !== null && part >= 0 && part <= loan.left;
  const extra = loan.more && fits && paid !== null && paid > loan.due && part < loan.left;
  return (
    <ActionForm action={payLoan} resetOnSuccess={false} aria-label={W.pay} className="max-w-3xl">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="loan" value={loan.id} />
      <div className={cn(CARD, "grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6")}>
        <FormField name="date" label={W.payOn} required>
          <Input type="date" defaultValue={today} min={loan.first} max={today} />
        </FormField>
        <FormField name="account" label={W.payFrom} required>
          <Select value={account} onChange={(e) => setAccount(e.target.value)}>
            <PlaceOptions places={places} />
          </Select>
        </FormField>
        <AmountField
          label={W.payAmount}
          currency={loan.currency}
          value={amount}
          onChange={setAmount}
        />
        <FormField name="interest" label={W.payInterest} hint={W.payInterestHint} required>
          <Input
            inputMode="decimal"
            maxLength={24}
            autoComplete="off"
            value={interest}
            onChange={(e) => setInterest(e.target.value)}
          />
        </FormField>
        {other ? (
          <FormField name="paid" label={W.payLeft(currency)} required>
            <Input inputMode="decimal" maxLength={24} autoComplete="off" />
          </FormField>
        ) : null}
        <RateInput main={main} currency={currency} />
        {extra ? (
          <FormField name="after" label={W.payMore} required className="sm:col-span-2">
            <Select defaultValue="shorter">
              <option value="shorter">{W.payMores.shorter}</option>
              <option value="smaller">{W.payMores.smaller}</option>
            </Select>
          </FormField>
        ) : null}
        <FormField name="reference" label={W.reference}>
          <Input maxLength={80} autoComplete="off" />
        </FormField>
        <div className="flex flex-col gap-4 border-t border-border pt-5 sm:col-span-2">
          <p role="status" className="font-medium empty:hidden">
            {fits && ofIt !== null
              ? W.paySplit(
                  show.money(part, loan.currency),
                  show.money(ofIt, loan.currency),
                  show.money(loan.left - part, loan.currency),
                )
              : ""}
          </p>
          <PurposeField />
          <div>
            <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
              {W.paySave}
            </SubmitButton>
          </div>
        </div>
      </div>
    </ActionForm>
  );
}
