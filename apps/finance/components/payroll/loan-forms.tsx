"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { changeLoan, giveLoan, takeLoanBack } from "@/app/(app)/payroll/salary-actions";
import { FormField } from "@/components/action-form";
import { AmountField, type MoneyPlace, PlaceOptions, RateInput } from "@/components/money/fields";
import { DialogForm } from "@/components/settings/dialog-form";
import { PurposeField } from "@/components/money/purpose-field";
import { words } from "@/words";

const W = words.payroll;
type Person = { id: string; name: string; currency: string };

/** An advance or a loan, taken back with the next payslips (FIN-51). */
export function GiveLoan(props: {
  people: Person[];
  places: MoneyPlace[];
  main: string;
  today: string;
  /** The one whose page this is. */
  who?: string;
  look?: "accent" | "secondary";
}) {
  return (
    <DialogForm
      action={giveLoan}
      button={W.give}
      look={props.look}
      small={props.look !== "accent"}
      title={W.give}
      about={W.advancesAbout}
    >
      <GiveFields {...props} />
    </DialogForm>
  );
}

function GiveFields({
  people,
  places,
  main,
  today,
  who: first,
}: React.ComponentProps<typeof GiveLoan>) {
  const [id] = useState(() => crypto.randomUUID());
  const [who, setWho] = useState(first ?? "");
  const [amount, setAmount] = useState("");
  const currency = people.find((p) => p.id === who)?.currency;
  // Money is given in the currency of the salary, so it can be taken back from it.
  const own = currency ? places.filter((p) => p.currency === currency) : places;
  return (
    <>
      <input type="hidden" name="id" value={id} />
      {first ? (
        <input type="hidden" name="employee" value={first} />
      ) : (
        <FormField name="employee" label={W.employee} required>
          <Select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">{W.errors.employee}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </FormField>
      )}
      <FormField name="kind" label={W.giveKind} required>
        <Select defaultValue="advance">
          {Object.entries(W.giveKinds).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </FormField>
      <AmountField currency={currency ?? main} value={amount} onChange={setAmount} />
      <FormField
        name="account_id"
        label={W.giveFrom}
        hint={
          currency
            ? own.length === 0
              ? W.noPlace(currency)
              : currency === main
                ? undefined
                : W.giveCurrency(currency)
            : undefined
        }
        required
      >
        <Select key={currency} defaultValue={own.length === 1 ? own[0]?.id : ""}>
          <PlaceOptions places={own} />
        </Select>
      </FormField>
      <RateInput key={`rate-${currency}`} main={main} currency={currency ?? main} />
      <FormField name="date" label={W.given} required>
        <Input type="date" defaultValue={today} max={today} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="monthly" label={W.giveMonthly} required>
          <Input inputMode="decimal" autoComplete="off" />
        </FormField>
        <FormField name="first_month" label={W.giveFirst} required>
          <Input type="month" defaultValue={today.slice(0, 7)} />
        </FormField>
      </div>
      <FormField name="note" label={W.giveNote}>
        <Input maxLength={300} autoComplete="off" />
      </FormField>
      <PurposeField />
    </>
  );
}

export function ChangeLoan({
  id,
  currency,
  monthly,
  month,
}: {
  id: string;
  currency: string;
  monthly: string;
  /** The first month offered: this one. */
  month: string;
}) {
  return (
    <DialogForm action={changeLoan} button={W.advanceChange} title={W.advanceChange}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="currency" value={currency} />
      <FormField name="monthly" label={`${W.giveMonthly}, ${currency}`} required>
        <Input inputMode="decimal" autoComplete="off" defaultValue={monthly} />
      </FormField>
      <FormField name="first_month" label={W.giveFirst} required>
        <Input type="month" defaultValue={month} />
      </FormField>
    </DialogForm>
  );
}

export function TakeLoanBack(props: {
  loan: string;
  open: string;
  currency: string;
  places: MoneyPlace[];
  main: string;
  today: string;
}) {
  return (
    <DialogForm action={takeLoanBack} button={W.advanceTake} title={W.advanceTake}>
      <TakeFields {...props} />
    </DialogForm>
  );
}
function TakeFields({
  loan,
  open,
  currency,
  places,
  main,
  today,
}: React.ComponentProps<typeof TakeLoanBack>) {
  const [id] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState(open);
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="loan" value={loan} />
      <AmountField currency={currency} value={amount} onChange={setAmount} />
      <FormField
        name="account_id"
        label={W.advanceTakenInto}
        hint={places.length === 0 ? W.noPlace(currency) : undefined}
        required
      >
        <Select defaultValue={places.length === 1 ? places[0]?.id : ""}>
          <PlaceOptions places={places} />
        </Select>
      </FormField>
      <RateInput main={main} currency={currency} />
      <FormField name="date" label={W.payDate} required>
        <Input type="date" defaultValue={today} max={today} />
      </FormField>
    </>
  );
}
