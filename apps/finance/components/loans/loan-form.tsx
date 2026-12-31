"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { useState } from "react";
import { addLoan, changeLoan } from "@/app/(app)/loans/actions";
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
import { minorOf } from "@/lib/amounts";
import { EVERY, planOf, WAYS } from "@/lib/loan-schema";
import { words } from "@/words";
import { PlanPreview } from "./plan";

const W = words.loans;

export type LoanStart = {
  id: string;
  name: string;
  lender: string;
  percent: string;
  way: string;
  every: string;
  payments: string;
  first_on: string;
  each: string;
  note: string;
};

/**
 * A new loan, or a new plan for what is open on one (`change`). The plan stands beside the form and
 * follows what is typed.
 */
export function LoanForm({
  start,
  people,
  main,
  country,
  today,
  add,
  change,
}: {
  start: LoanStart;
  people: Choice[];
  main: string;
  country: string;
  today: string;
  add?: {
    places: MoneyPlace[];
    usual: string;
    currencies: string[];
    /** What stands on "Loans" and belongs to no loan here, by currency, as text for the field. */
    open: { currency: string; amount: string }[];
    got: "money" | "books";
  };
  change?: { revision: number; currency: string; left: number };
}) {
  const [v, setV] = useState(start);
  const set = (key: keyof LoanStart) => (value: string) =>
    setV((old) => ({ ...old, [key]: value }));
  const typed = (key: keyof LoanStart) => ({
    value: v[key],
    onChange: (e: { target: { value: string } }) => set(key)(e.target.value),
  });
  const [got, setGot] = useState(add?.got ?? "money");
  const [account, setAccount] = useState(add?.usual ?? "");
  const firstOpen = add?.open[0];
  const [chosen, setChosen] = useState(firstOpen?.currency ?? main);
  const [amount, setAmount] = useState(got === "books" ? (firstOpen?.amount ?? "") : "");
  const books = got === "books";
  const currency =
    change?.currency ??
    (books ? chosen : (add?.places.find((p) => p.id === account)?.currency ?? main));
  const input = planOf(
    { ...v, amount: change ? change.left : minorOf(amount, currency, country) },
    currency,
    country,
  );
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <ActionForm
        action={change ? changeLoan : addLoan}
        resetOnSuccess={false}
        aria-label={change ? W.change : W.form}
      >
        <input type="hidden" name="id" value={start.id} />
        {change ? <input type="hidden" name="revision" value={change.revision} /> : null}
        <div className={cn(CARD, "grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6")}>
          <FormField
            name="name"
            label={W.name}
            hint={W.nameHint}
            required
            className="sm:col-span-2"
          >
            <Input maxLength={160} autoComplete="off" {...typed("name")} />
          </FormField>
          <PersonField
            name="party_id"
            nameField="party_name"
            label={W.lenderOf}
            nameLabel={W.lenderName}
            none={W.nobody}
            people={people}
            value={v.lender}
            onChange={set("lender")}
          />
          {add ? (
            <>
              <input type="hidden" name="currency" value={currency} />
              <FormField name="got" label={W.got} required className="sm:col-span-2">
                <Select
                  value={got}
                  onChange={(e) => {
                    const next = e.target.value === "books" ? "books" : "money";
                    setGot(next);
                    if (next === "books" && firstOpen && !amount) setAmount(firstOpen.amount);
                  }}
                >
                  <option value="money">{W.gots.money}</option>
                  <option value="books">{W.gots.books}</option>
                </Select>
              </FormField>
              {books ? (
                <FormField name="books_currency" label={W.currency} required>
                  <Select
                    value={chosen}
                    onChange={(e) => {
                      setChosen(e.target.value);
                      setAmount(add.open.find((o) => o.currency === e.target.value)?.amount ?? "");
                    }}
                  >
                    {add.currencies.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </Select>
                </FormField>
              ) : (
                <FormField name="account" label={W.account} required>
                  <Select value={account} onChange={(e) => setAccount(e.target.value)}>
                    <PlaceOptions places={add.places} />
                  </Select>
                </FormField>
              )}
              <AmountField
                label={books ? W.amountBooks : W.amount}
                currency={currency}
                value={amount}
                onChange={setAmount}
              />
              <FormField name="day" label={books ? W.dayBooks : W.day} required>
                <Input type="date" defaultValue={today} max={today} />
              </FormField>
              {books ? null : (
                <>
                  <RateInput main={main} currency={currency} />
                  <FormField name="reference" label={W.reference}>
                    <Input maxLength={80} autoComplete="off" />
                  </FormField>
                </>
              )}
            </>
          ) : null}
          <FormField name="way" label={W.way} required className="sm:col-span-2">
            <Select {...typed("way")}>
              {WAYS.map((way) => (
                <option key={way} value={way}>
                  {W.ways[way]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField name="percent" label={W.percent} hint={W.percentHint} required>
            <Input inputMode="decimal" maxLength={8} autoComplete="off" {...typed("percent")} />
          </FormField>
          <FormField name="every" label={W.every} required>
            <Select {...typed("every")}>
              {EVERY.map((every) => (
                <option key={every} value={every}>
                  {W.everys[every]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField name="payments" label={W.payments} required>
            <Input inputMode="numeric" maxLength={3} autoComplete="off" {...typed("payments")} />
          </FormField>
          <FormField name="first_on" label={change ? W.nextOn : W.firstOn} required>
            <Input type="date" {...typed("first_on")} />
          </FormField>
          {v.way === "end" ? null : (
            <FormField
              name="each"
              label={v.way === "equal" ? W.each : W.eachPart}
              hint={W.eachHint}
            >
              <Input inputMode="decimal" maxLength={24} autoComplete="off" {...typed("each")} />
            </FormField>
          )}
          <FormField name="note" label={W.note} className="sm:col-span-2">
            <Textarea rows={2} maxLength={1000} defaultValue={start.note} />
          </FormField>
          <div className="sm:col-span-2">
            <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
              {change ? W.changeSave : W.save}
            </SubmitButton>
          </div>
        </div>
      </ActionForm>
      <PlanPreview input={input} currency={currency} country={country} />
    </div>
  );
}
