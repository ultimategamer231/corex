"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useMemo, useState } from "react";
import { correctMove, giveMoney, moveMoney } from "@/app/(app)/transactions/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { minorOf } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import { words } from "@/words";
import { AmountField, type MoneyPlace, PersonField, PlaceOptions, RateInput } from "./fields";
import { PurposeField } from "@/components/money/purpose-field";
import { type Choice } from "./options";

const W = words.money;
const SHEET = `${CARD} grid max-w-3xl gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6`;

export type MoveValues = {
  from: string;
  to: string;
  amount: string;
  arrived: string;
  fee: string;
  date: string;
  memo: string;
  rate?: { rate: string; divides: boolean };
};
type Shared = {
  id: string;
  places: MoneyPlace[];
  main: string;
  country: string;
  today: string;
};

/** Money between two own accounts, also in two currencies, or back from a person. */
export function MoveForm({
  id,
  places,
  main,
  country,
  today,
  start,
  corrects,
}: Shared & { start: MoveValues; corrects?: { id: string } }) {
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(start.to);
  const [amount, setAmount] = useState(start.amount);
  const [arrived, setArrived] = useState(start.arrived);
  const [fee, setFee] = useState(start.fee);
  const show = useMemo(() => showFor(country), [country]);
  const currencyOf = (place: string) => places.find((p) => p.id === place)?.currency;
  const currency = currencyOf(from) ?? main;
  const other = currencyOf(to) ?? currency;
  const minor = minorOf(amount, currency, country);
  return (
    <ActionForm
      action={corrects ? correctMove : moveMoney}
      resetOnSuccess={false}
      aria-label={corrects ? W.forms.correct : W.forms.transfer}
    >
      <input type="hidden" name="id" value={id} />
      {corrects ? <input type="hidden" name="old_id" value={corrects.id} /> : null}
      <div className={SHEET}>
        <FormField name="account_id" label={W.moveFrom} required>
          <Select value={from} onChange={(e) => setFrom(e.target.value)}>
            <PlaceOptions places={places} />
          </Select>
        </FormField>
        <FormField name="to_account_id" label={W.moveTo} required>
          <Select value={to} onChange={(e) => setTo(e.target.value)}>
            <PlaceOptions places={places.filter((p) => p.id !== from)} />
          </Select>
        </FormField>
        <div className="sm:col-span-2">
          <AmountField currency={currency} value={amount} onChange={setAmount} />
        </div>
        {other === currency ? null : (
          <div className="sm:col-span-2">
            <AmountField
              name="to_amount"
              label={W.arrived(other)}
              currency={other}
              value={arrived}
              onChange={setArrived}
            />
          </div>
        )}
        <FormField name="fee" label={W.fee} hint={W.feeHint}>
          <Input
            inputMode="decimal"
            autoComplete="off"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
          />
        </FormField>
        <FormField name="date" label={W.date} required>
          <Input type="date" defaultValue={start.date} max={today} />
        </FormField>
        {/* With the main currency on one side the two amounts are the rate. */}
        {other !== currency && (other === main || currency === main) ? null : (
          <RateInput
            key={currency}
            main={main}
            currency={currency}
            value={from === start.from ? start.rate : undefined}
          />
        )}
        <FormField name="memo" label={W.note} className="sm:col-span-2">
          <Input maxLength={500} autoComplete="off" defaultValue={start.memo} />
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
    </ActionForm>
  );
}

/** Money for a person to buy something (FIN-72). */
export function GiveForm({
  id,
  places,
  staff,
  main,
  country,
  today,
  from,
}: Shared & { staff: Choice[]; from: string }) {
  const [place, setPlace] = useState(from);
  const [person, setPerson] = useState("");
  const [amount, setAmount] = useState("");
  const show = useMemo(() => showFor(country), [country]);
  const currency = places.find((p) => p.id === place)?.currency ?? main;
  const minor = minorOf(amount, currency, country);
  return (
    <ActionForm action={giveMoney} resetOnSuccess={false} aria-label={W.forms.give}>
      <input type="hidden" name="id" value={id} />
      <div className={SHEET}>
        <PersonField
          name="person"
          nameField="person_name"
          label={W.giveTo}
          nameLabel={W.giveName}
          none={W.choose}
          people={staff}
          value={person}
          onChange={setPerson}
          required
        />
        <FormField name="account_id" label={W.giveFrom} required>
          <Select value={place} onChange={(e) => setPlace(e.target.value)}>
            <PlaceOptions places={places} />
          </Select>
        </FormField>
        <div className="sm:col-span-2">
          <AmountField currency={currency} value={amount} onChange={setAmount} />
        </div>
        <FormField name="memo" label={W.giveWhy}>
          <Input maxLength={500} autoComplete="off" />
        </FormField>
        <FormField name="date" label={W.date} required>
          <Input type="date" defaultValue={today} max={today} />
        </FormField>
        <RateInput key={currency} main={main} currency={currency} />
        <div className="sm:col-span-2">
          <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
            {minor === null ? W.save : W.saveAmount(show.money(minor, currency))}
          </SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
