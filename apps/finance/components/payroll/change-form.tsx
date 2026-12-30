"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { saveChange } from "@/app/(app)/payroll/salary-actions";
import { FormField } from "@/components/action-form";
import { Tick } from "@/components/closing/tick";
import { AmountField } from "@/components/money/fields";
import { DialogForm } from "@/components/settings/dialog-form";
import { words } from "@/words";

const W = words.payroll;
type Person = { id: string; name: string; currency: string };

/** Something for one month only (FIN-98). */
export function ChangeForm(props: { month: string; people: Person[] }) {
  return (
    <DialogForm
      action={saveChange}
      button={W.onlyAdd}
      small
      title={W.onlyAdd}
      about={W.onlyAbout}
      saving={W.preparing}
    >
      <Fields {...props} />
    </DialogForm>
  );
}

function Fields({ month, people }: { month: string; people: Person[] }) {
  const [id] = useState(() => crypto.randomUUID());
  const [who, setWho] = useState("");
  const [kind, setKind] = useState("bonus");
  const [amount, setAmount] = useState("");
  const currency = people.find((p) => p.id === who)?.currency ?? people[0]?.currency ?? "";
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="run" value={month} />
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
      <FormField name="kind" label={W.onlyKind} required>
        <Select value={kind} onChange={(e) => setKind(e.target.value)}>
          {Object.entries(W.onlyKinds).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField name="name" label={W.onlyName} hint={W.onlyNameHint} required>
        <Input maxLength={80} autoComplete="off" />
      </FormField>
      <AmountField
        currency={currency}
        value={amount}
        onChange={setAmount}
        hint={kind === "base" ? W.onlyAmountHint : undefined}
      />
      {kind === "bonus" ? (
        <Tick name="taxable" checked>
          {W.onlyTaxed}
        </Tick>
      ) : null}
    </>
  );
}
