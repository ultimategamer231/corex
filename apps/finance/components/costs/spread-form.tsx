"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { spreadCost } from "@/app/(app)/costs/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { minorOf } from "@/lib/amounts";
import type { SpreadSource } from "@/lib/costs";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.costs;

/** Which cost, how much of it, and over which months (FIN-100). */
export function SpreadForm({
  id,
  kind,
  source,
  name,
  first,
  open,
  main,
  country,
}: {
  id: string;
  kind: SpreadSource;
  source: string;
  name: string;
  /** "2027-01" */
  first: string;
  open: { account: string; label: string; amount: string }[];
  main: string;
  country: string;
}) {
  const [account, setAccount] = useState(open[0]?.account ?? "");
  const [amount, setAmount] = useState(open[0]?.amount ?? "");
  const [months, setMonths] = useState("12");
  const minor = minorOf(amount, main, country);
  const n = Number(months);
  return (
    <ActionForm action={spreadCost} className={`${CARD} max-w-3xl gap-5 p-4 sm:p-6`}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="source" value={source} />
      <div className="grid gap-4 sm:grid-cols-2">
        {open.length > 1 ? (
          <div className="sm:col-span-2">
            <FormField name="account" label={W.which} required>
              <Select
                value={account}
                onChange={(e) => {
                  setAccount(e.target.value);
                  setAmount(open.find((o) => o.account === e.target.value)?.amount ?? "");
                }}
              >
                {open.map((o) => (
                  <option key={o.account} value={o.account}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        ) : (
          <input type="hidden" name="account" value={account} />
        )}
        <div className="sm:col-span-2">
          <FormField name="name" label={W.name} hint={W.nameHint} required>
            <Input maxLength={160} autoComplete="off" defaultValue={name} />
          </FormField>
        </div>
        <div className="sm:col-span-2">
          <FormField name="amount" label={W.howMuch(main)} required>
            <Input
              inputMode="decimal"
              maxLength={24}
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </FormField>
        </div>
        <FormField name="first" label={W.first} required>
          <Input type="month" defaultValue={first} />
        </FormField>
        <FormField name="months" label={W.count} hint={W.countHint} required>
          <Input
            inputMode="numeric"
            maxLength={3}
            autoComplete="off"
            value={months}
            onChange={(e) => setMonths(e.target.value)}
          />
        </FormField>
      </div>
      {minor && Number.isInteger(n) && n >= 2 && n <= 120 ? (
        <p role="status" className="font-semibold">
          {W.preview(showFor(country).money(Math.round(minor / n), main))}
        </p>
      ) : null}
      <p className="text-[15px] text-muted">{W.paidNote}</p>
      <SubmitButton variant="accent" className="self-start" pendingLabel={words.buttons.saving}>
        {W.save}
      </SubmitButton>
    </ActionForm>
  );
}
