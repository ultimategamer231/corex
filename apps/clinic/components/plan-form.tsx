"use client";

import { money } from "@corex/product/format";
import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { makePlan } from "@/app/(app)/plans/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";

type Choice = { id: string; name: string; price_minor: number; currency: string };

const MAX_LINES = 20;
const FIRST = [{ key: 0, choice: "", times: "1" }];

/** The doctor's plan: treatments from the price list, how many times, and a note for the desk. */
export function PlanForm({ encounterId, choices }: { encounterId: string; choices: Choice[] }) {
  const [lines, setLines] = useState(FIRST);
  const byId = new Map(choices.map((c) => [c.id, c]));
  const chosen = lines.flatMap((l) => {
    const choice = byId.get(l.choice);
    const times = Number(l.times);
    return choice && Number.isInteger(times) && times > 0 ? [{ choice, times }] : [];
  });
  // One plan has one currency, so the first choice sets it (CLN-29).
  const currency = chosen[0]?.choice.currency;
  const total = chosen.reduce((sum, c) => sum + Number(c.choice.price_minor) * c.times, 0);
  const change = (key: number, to: Partial<(typeof lines)[number]>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...to } : l)));
  return (
    <ActionForm
      action={makePlan}
      onSuccess={() => setLines(FIRST)}
      aria-label="Make a treatment plan"
      className="py-3"
    >
      <input type="hidden" name="encounter_id" value={encounterId} />
      {lines.map((l, i) => (
        <fieldset
          key={l.key}
          className="flex flex-col gap-3 border-b border-border pb-4 last-of-type:border-0"
        >
          <legend className="sr-only">Treatment {i + 1}</legend>
          <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
            <FormField name={`treatment_${l.key}`} label="Treatment" required>
              <Select value={l.choice} onChange={(e) => change(l.key, { choice: e.target.value })}>
                <option value="">Choose from the price list</option>
                {choices
                  .filter((c) => i === 0 || !currency || c.currency === currency)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}: {money(c.price_minor, c.currency)}
                    </option>
                  ))}
              </Select>
            </FormField>
            <FormField name={`times_${l.key}`} label="Times" required>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={60}
                value={l.times}
                onChange={(e) => change(l.key, { times: e.target.value })}
              />
            </FormField>
          </div>
          <div className="flex items-end gap-3">
            <FormField
              name={`note_${l.key}`}
              label="Note"
              hint={i === 0 ? "The front desk and the patient read this." : undefined}
              className="min-w-0 flex-1"
            >
              <Input autoComplete="off" maxLength={200} />
            </FormField>
            {i > 0 ? (
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label={`Remove treatment ${i + 1}`}
                onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}
              >
                <X aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        </fieldset>
      ))}
      {lines.length < MAX_LINES ? (
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() =>
            setLines((all) => [
              ...all,
              { key: Math.max(...all.map((l) => l.key)) + 1, choice: "", times: "1" },
            ])
          }
        >
          <Plus aria-hidden="true" />
          Add a treatment
        </Button>
      ) : null}
      <p
        aria-live="polite"
        className="flex justify-between border-t border-border-strong pt-3 font-bold"
      >
        <span>Total</span>
        <span className="tabular-nums">{currency ? money(total, currency) : "-"}</span>
      </p>
      <div>
        <SubmitButton pendingLabel="Making the plan...">Make the plan</SubmitButton>
      </div>
    </ActionForm>
  );
}
