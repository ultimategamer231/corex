"use client";

import { Input } from "@corex/ui/components/input";
import { Textarea } from "@corex/ui/components/textarea";
import { useMemo } from "react";
import { finishMatching } from "@/app/(app)/accounts/bank-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { forInput } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.bank;

/** The last step: the day, and what the bank says it has. */
export function FinishForm({
  id,
  account,
  currency,
  country,
  open,
  startOff,
  day,
  balance,
  today,
}: {
  id: string;
  account: string;
  currency: string;
  country: string;
  open: number;
  /** What the books and the bank were apart before the first statement. */
  startOff: number;
  day: string;
  balance: number | null;
  today: string;
}) {
  const show = useMemo(() => showFor(country), [country]);
  const typed =
    balance === null
      ? ""
      : `${balance < 0 ? "-" : ""}${forInput(Math.abs(balance), currency, country)}`;
  return (
    <Card aria-labelledby="finish-title">
      <CardHead id="finish-title" title={W.finish}>
        <p className="w-full text-[15px] text-muted">
          {open > 0 ? W.finishOpen(open) : W.finishAbout}
        </p>
      </CardHead>
      <ActionForm
        action={finishMatching}
        resetOnSuccess={false}
        aria-label={W.finish}
        className="px-4 pb-5 sm:px-6"
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="account" value={account} />
        <div className="grid max-w-3xl gap-x-4 gap-y-5 sm:grid-cols-2">
          <FormField name="day" label={W.finishDay} required>
            <Input type="date" defaultValue={day} max={today} />
          </FormField>
          <FormField name="balance" label={`${W.finishBalance} (${currency})`} required>
            <Input
              inputMode="decimal"
              autoComplete="off"
              defaultValue={typed}
              className="tabular-nums"
            />
          </FormField>
          {startOff !== 0 ? (
            <FormField
              name="reason"
              label={W.reason}
              hint={W.startOff(show.money(Math.abs(startOff), currency))}
              required
              className="sm:col-span-2"
            >
              <Textarea rows={2} maxLength={500} />
            </FormField>
          ) : null}
          <div className="sm:col-span-2">
            <SubmitButton pendingLabel={W.finishing} disabled={open > 0} className="max-sm:w-full">
              {W.finishButton}
            </SubmitButton>
          </div>
        </div>
      </ActionForm>
    </Card>
  );
}
