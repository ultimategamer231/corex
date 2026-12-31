"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { useRef, useState } from "react";
import { saveHours } from "@/app/(app)/hours/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import type { ProjectChoice } from "@/components/labels/fields";
import { type Choice, options } from "@/components/money/options";
import { useReset } from "@/components/money/use-reset";
import { words } from "@/words";

const W = words.hours;

export type HoursValues = {
  employee: string;
  date: string;
  time: string;
  project: string;
  billable: boolean;
  note: string;
  /** Hours that exist: what they were when this page was opened. */
  seen?: string;
};

/** The hours of one day. Staff write their own; the office chooses who worked. */
export function HoursForm({
  id,
  people,
  projects,
  today,
  start,
}: {
  id: string;
  /** Null for staff, who are not asked. */
  people: Choice[] | null;
  projects: ProjectChoice[];
  today: string;
  start: HoursValues;
}) {
  const top = useRef<HTMLDivElement>(null);
  const [project, setProject] = useState(start.project);
  const [billable, setBillable] = useState(start.billable);
  const [round, setRound] = useState(0);
  // The person and the project stay: the next day is often the same.
  useReset(top, () => setRound((n) => n + 1));
  const pays = projects.some((p) => p.id === project && p.customer !== null);
  const title = start.seen ? W.edit : W.add;
  return (
    <ActionForm
      action={saveHours}
      work={start.seen ? undefined : "hours"}
      resetOnSuccess={false}
      aria-label={title}
      className="max-w-2xl"
    >
      <input type="hidden" name="id" value={id} />
      {start.seen ? <input type="hidden" name="seen" value={start.seen} /> : null}
      {people ? <input type="hidden" name="needs_who" value="yes" /> : null}
      <div ref={top} className={`${CARD} grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6`}>
        {people ? (
          <FormField name="employee" label={W.who} required className="sm:col-span-2">
            <Select defaultValue={start.employee}>
              <option value="">{words.money.choose}</option>
              {options(people)}
            </Select>
          </FormField>
        ) : null}
        <FormField name="date" label={W.day} required>
          <Input type="date" max={today} defaultValue={start.date} />
        </FormField>
        <FormField name="time" label={W.time} hint={W.timeHint} required>
          <Input
            key={round}
            inputMode="text"
            autoComplete="off"
            maxLength={5}
            defaultValue={round === 0 ? start.time : ""}
          />
        </FormField>
        {projects.length > 0 ? (
          <FormField name="project" label={W.project} className="sm:col-span-2">
            <Select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">{W.noProject}</option>
              {options(projects)}
            </Select>
          </FormField>
        ) : null}
        {pays ? (
          <label className="flex min-h-11 items-center gap-2.5 font-medium sm:col-span-2">
            <input
              type="checkbox"
              name="billable"
              checked={billable}
              onChange={(e) => setBillable(e.target.checked)}
              className="size-5 accent-primary"
            />
            {W.billable}
          </label>
        ) : null}
        <FormField name="note" label={W.note} className="sm:col-span-2">
          <Textarea
            key={round}
            rows={2}
            maxLength={500}
            defaultValue={round === 0 ? start.note : ""}
          />
        </FormField>
        <div className="sm:col-span-2">
          <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
            {W.save}
          </SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
