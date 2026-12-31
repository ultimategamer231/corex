"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { useMemo, useRef, useState } from "react";
import { correctEntry, recordEntry } from "@/app/(app)/transactions/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { minorOf } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import type { Tax } from "@/lib/tax-rates";
import { words } from "@/words";
import { AmountField, type MoneyPlace, PersonField, PlaceOptions, RateInput } from "./fields";
import type { Labels } from "@/components/labels/fields";
import { type Choice } from "./options";
import { type Part, Parts } from "./parts";
import { Photos } from "./photos";
import { PurposeField } from "@/components/money/purpose-field";
import { useReset } from "./use-reset";

const W = words.money;

export type EntryValues = {
  account: string;
  amount: string;
  parts: {
    account: string;
    amount: string;
    tax: string;
    taxAmount: string;
    project?: string | null;
    branch?: string | null;
  }[];
  person: string;
  date: string;
  memo: string;
  reference: string;
  rate?: { rate: string; divides: boolean };
};

/** Money in or out, new or corrected. New entries are also kept without internet. */
export function MoneyForm({
  kind,
  id,
  places,
  categories,
  taxes,
  labels,
  people,
  main,
  country,
  today,
  maxMb,
  start,
  corrects,
}: {
  kind: "in" | "out";
  id: string;
  places: MoneyPlace[];
  categories: Choice[];
  taxes: Tax[];
  labels: Labels;
  people: Choice[];
  main: string;
  country: string;
  today: string;
  maxMb: number;
  start: EntryValues;
  corrects?: { id: string; photos: number };
}) {
  const top = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(start.account);
  const [amount, setAmount] = useState(start.amount);
  const [date, setDate] = useState(start.date);
  const [person, setPerson] = useState(start.person);
  const first = () => start.parts.map((p, key): Part => ({ key, ...p }));
  const [parts, setParts] = useState<Part[]>(first);
  useReset(top, () => {
    // The account and the day stay: the next receipt is often from the same box.
    setAmount("");
    setPerson("");
    setParts([{ key: 0, account: "", amount: "", tax: "", taxAmount: "" }]);
  });

  const show = useMemo(() => showFor(country), [country]);
  const currency = places.find((p) => p.id === place)?.currency ?? main;
  const minor = minorOf(amount, currency, country);
  const title = corrects ? W.forms.correct : W.forms[kind];
  return (
    <ActionForm
      action={corrects ? correctEntry : recordEntry}
      offline={corrects ? undefined : "entries"}
      work={corrects ? undefined : "money"}
      resetOnSuccess={false}
      aria-label={title}
      className="max-w-5xl"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="type" value={kind === "in" ? "income" : "expense"} />
      {corrects ? <input type="hidden" name="old_id" value={corrects.id} /> : null}
      <div ref={top} className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-7">
        <Photos maxMb={maxMb} kept={corrects?.photos} />
        <div className={`${CARD} grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6`}>
          <div className="sm:col-span-2">
            <AmountField currency={currency} value={amount} onChange={setAmount} />
          </div>
          <FormField name="account_id" label={kind === "in" ? W.paidInto : W.paidFrom} required>
            <Select value={place} onChange={(e) => setPlace(e.target.value)}>
              <PlaceOptions places={places} />
            </Select>
          </FormField>
          <FormField name="date" label={W.date} required>
            <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <div className="sm:col-span-2">
            <Parts
              categories={categories}
              taxes={taxes}
              labels={labels}
              date={date}
              asWritten={kind === "out"}
              parts={parts}
              onChange={setParts}
              total={amount}
              currency={currency}
              country={country}
              show={show}
            />
          </div>
          <PersonField
            name="counterparty_id"
            nameField="contact_name"
            label={kind === "in" ? W.receivedFrom : W.paidTo}
            nameLabel={W.newName}
            none={W.nobody}
            people={people}
            value={person}
            onChange={setPerson}
          />
          <FormField name="reference" label={W.reference}>
            <Input maxLength={100} autoComplete="off" defaultValue={start.reference} />
          </FormField>
          <RateInput
            key={currency}
            main={main}
            currency={currency}
            value={place === start.account ? start.rate : undefined}
          />
          <FormField name="memo" label={W.note} className="sm:col-span-2">
            <Textarea rows={2} maxLength={500} defaultValue={start.memo} />
          </FormField>
          {corrects ? (
            <FormField name="reason" label={W.why} required className="sm:col-span-2">
              <Input maxLength={500} autoComplete="off" />
            </FormField>
          ) : null}
          <PurposeField />
          <div className="sm:col-span-2">
            <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
              {corrects
                ? W.saveCorrection
                : minor === null
                  ? W.save
                  : W.saveAmount(show.money(minor, currency))}
            </SubmitButton>
          </div>
        </div>
      </div>
    </ActionForm>
  );
}
