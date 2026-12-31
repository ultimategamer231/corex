"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { useState } from "react";
import { leaveThing } from "@/app/(app)/owned/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import {
  AmountField,
  type MoneyPlace,
  PersonField,
  PlaceOptions,
  RateInput,
} from "@/components/money/fields";
import type { Choice } from "@/components/money/options";
import { words } from "@/words";

const W = words.things;

/** Sold, or gone: the day, the reason, and the money when it came at once (FIN-110). */
export function LeaveForm({
  id,
  moneyId,
  worth,
  places,
  usual,
  people,
  first,
  today,
  main,
}: {
  id: string;
  moneyId: string;
  /** What it is worth in the books, as text. */
  worth: string;
  places: MoneyPlace[];
  usual: string;
  people: Choice[];
  first: string;
  today: string;
  main: string;
}) {
  const [what, setWhat] = useState("sold");
  const [paid, setPaid] = useState("now");
  const [account, setAccount] = useState(usual);
  const [amount, setAmount] = useState("");
  const [person, setPerson] = useState("");
  const currency = places.find((p) => p.id === account)?.currency ?? main;
  const sold = what === "sold";
  return (
    <ActionForm
      action={leaveThing}
      resetOnSuccess={false}
      aria-label={W.leave}
      className="max-w-3xl"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="money_id" value={moneyId} />
      <div className={cn(CARD, "grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6")}>
        <p className="font-medium sm:col-span-2">{W.result(worth)}</p>
        <FormField name="what" label={W.what} required>
          <Select value={what} onChange={(e) => setWhat(e.target.value)}>
            <option value="sold">{W.whats.sold}</option>
            <option value="gone">{W.whats.gone}</option>
          </Select>
        </FormField>
        <FormField name="day" label={W.day} required>
          <Input type="date" defaultValue={today} min={first} max={today} />
        </FormField>
        {sold ? (
          <FormField name="paid" label={W.paid} required className="sm:col-span-2">
            <Select value={paid} onChange={(e) => setPaid(e.target.value)}>
              <option value="now">{W.paids.now}</option>
              <option value="later">{W.paids.later}</option>
            </Select>
          </FormField>
        ) : null}
        {sold && paid === "later" ? (
          <p className="text-muted sm:col-span-2">{W.laterAbout}</p>
        ) : null}
        {sold && paid === "now" ? (
          <>
            <FormField name="account" label={W.account} required>
              <Select value={account} onChange={(e) => setAccount(e.target.value)}>
                <PlaceOptions places={places} />
              </Select>
            </FormField>
            <AmountField label={W.amount} currency={currency} value={amount} onChange={setAmount} />
            <RateInput main={main} currency={currency} />
            <PersonField
              name="party_id"
              nameField="party_name"
              label={W.buyer}
              nameLabel={W.buyerName}
              none={W.nobody}
              people={people}
              value={person}
              onChange={setPerson}
            />
            <FormField name="reference" label={W.reference}>
              <Input maxLength={80} autoComplete="off" />
            </FormField>
          </>
        ) : null}
        <FormField
          name="reason"
          label={sold ? W.soldReason : W.reason}
          required={!sold}
          className="sm:col-span-2"
        >
          <Textarea rows={2} maxLength={500} />
        </FormField>
        <div className="sm:col-span-2">
          <SubmitButton size="lg" className="max-sm:w-full">
            {W.leaveSave}
          </SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
