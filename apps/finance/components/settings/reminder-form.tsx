"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { saveReminders } from "@/app/(app)/settings/selling-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { FieldError } from "@/components/money/fields";
import { REMINDER_MODES, type ReminderMode } from "@/lib/reminder-modes";
import { words } from "@/words";

const W = words.setup;
const R = W.reminders;
const MOST = 10;
type Step = { id: string; days: string; before: boolean; subject: string; words: string };

/** Who reminds, when, and with which words. */
export function ReminderForm({
  mode,
  steps: start,
}: {
  mode: ReminderMode;
  steps: { id: string; days: number; subject: string; words: string }[];
}) {
  const [steps, setSteps] = useState<Step[]>(() =>
    start.map((s) => ({ ...s, days: String(Math.abs(s.days)), before: s.days < 0 })),
  );
  const put = (id: string, change: Partial<Step>) =>
    setSteps((now) => now.map((s) => (s.id === id ? { ...s, ...change } : s)));
  return (
    <ActionForm
      action={saveReminders}
      resetOnSuccess={false}
      aria-label={R.title}
      className="max-w-3xl"
    >
      <input
        type="hidden"
        name="steps"
        value={JSON.stringify(
          steps.map((s) => ({
            id: s.id,
            days: s.days.trim() === "" ? null : Number(s.days) * (s.before ? -1 : 1),
            subject: s.subject,
            words: s.words,
          })),
        )}
      />
      <div className={`${CARD} p-4 sm:p-6`}>
        <FormField name="mode" label={R.how}>
          <Select defaultValue={mode}>
            {REMINDER_MODES.map((value) => (
              <option key={value} value={value}>
                {R.modes[value]}
              </option>
            ))}
          </Select>
        </FormField>
        <p className="mt-3 text-sm text-muted">{R.never}</p>
      </div>
      <section aria-labelledby="steps" className={`${CARD} overflow-hidden`}>
        <div className="border-b border-border px-4 py-4 sm:px-6">
          <h2 id="steps" className="font-display text-[19px] font-bold">
            {R.steps}
          </h2>
          <p className="mt-1 text-muted">{R.stepsAbout}</p>
          <p className="mt-3 text-sm font-medium">{R.places}</p>
          <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
            {Object.entries(R.placeNames).map(([place, what]) => (
              <li key={place}>
                <code className="font-semibold text-ink">{`{${place}}`}</code> {what}
              </li>
            ))}
          </ul>
        </div>
        <ul className="divide-y divide-border">
          {steps.map((s, i) => (
            <li key={s.id} className="flex flex-col gap-4 px-4 py-5 sm:px-6">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">{R.rule(i + 1)}</h3>
                <button
                  type="button"
                  aria-label={R.remove(i + 1)}
                  onClick={() => setSteps(steps.filter((x) => x.id !== s.id))}
                  className="grid size-11 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-ink"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </div>
              <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`days-${s.id}`}>{R.days}</Label>
                  <Input
                    id={`days-${s.id}`}
                    inputMode="numeric"
                    maxLength={3}
                    autoComplete="off"
                    value={s.days}
                    onChange={(e) => put(s.id, { days: e.target.value.replace(/\D/g, "") })}
                    className="text-right tabular-nums"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`when-${s.id}`}>{R.when}</Label>
                  <Select
                    id={`when-${s.id}`}
                    value={s.before ? "before" : "after"}
                    onChange={(e) => put(s.id, { before: e.target.value === "before" })}
                  >
                    <option value="before">{R.before}</option>
                    <option value="after">{R.after}</option>
                  </Select>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`subject-${s.id}`}>{R.subject}</Label>
                <Input
                  id={`subject-${s.id}`}
                  maxLength={200}
                  autoComplete="off"
                  value={s.subject}
                  onChange={(e) => put(s.id, { subject: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`words-${s.id}`}>{R.words}</Label>
                <Textarea
                  id={`words-${s.id}`}
                  rows={6}
                  maxLength={2000}
                  value={s.words}
                  onChange={(e) => put(s.id, { words: e.target.value })}
                />
              </div>
            </li>
          ))}
        </ul>
        {steps.length < MOST ? (
          <div className="border-t border-border bg-surface px-4 py-2 sm:px-6">
            <Button
              variant="ghost"
              onClick={() =>
                setSteps([
                  ...steps,
                  { id: crypto.randomUUID(), days: "", before: false, ...R.fresh },
                ])
              }
            >
              <Plus aria-hidden="true" />
              {R.add}
            </Button>
          </div>
        ) : null}
      </section>
      <FieldError name="steps" />
      <div>
        <SubmitButton variant="accent" size="lg">
          {W.save}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
