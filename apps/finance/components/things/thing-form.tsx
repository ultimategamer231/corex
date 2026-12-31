"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { useMemo, useState } from "react";
import { listThing } from "@/app/(app)/owned/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { AmountField } from "@/components/money/plain-amount";
import { type Choice, options } from "@/components/money/options";
import { forInput, priceOf } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.things;

/** What it is, how long it is used, and what that costs each month (FIN-55). */
export function ThingForm({
  id,
  source,
  bought,
  branches,
  lostBefore,
  main,
  country,
}: {
  id: string;
  source: string;
  bought: { name: string; day: string; open: number };
  branches: Choice[];
  /** Lost value in the books that belongs to nothing yet; 0 for something bought since. */
  lostBefore: number;
  main: string;
  country: string;
}) {
  const show = useMemo(() => showFor(country), [country]);
  const [loses, setLoses] = useState("yes");
  const [v, setV] = useState({
    cost: forInput(bought.open, main, country),
    long: "5",
    unit: "years",
    end: "0",
    first: bought.day.slice(0, 7),
    before: "0",
  });
  const set = (key: keyof typeof v) => (value: string) => setV((old) => ({ ...old, [key]: value }));
  const months = Number(v.long) * (v.unit === "years" ? 12 : 1);
  const [cost, end, before] = [v.cost, v.end, v.before].map((t) =>
    priceOf(t || "0", main, country),
  );
  const rest = (cost ?? 0) - (end ?? 0) - (before ?? 0);
  const [year = 0, month = 0] = v.first.split("-").map(Number);
  const known = Number.isInteger(months) && months > 0 && months <= 1200 && rest > 0 && year > 1900;
  const day = (n: number) => new Date(Date.UTC(year, month - 1 + n, 1)).toISOString().slice(0, 10);
  const typed = (key: keyof typeof v) => ({
    value: v[key],
    onChange: (e: { target: { value: string } }) => set(key)(e.target.value),
  });
  const amount = { inputMode: "decimal", maxLength: 24, autoComplete: "off" } as const;
  return (
    <ActionForm action={listThing} resetOnSuccess={false} aria-label={W.form} className="max-w-3xl">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="source" value={source} />
      <div className={cn(CARD, "grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6")}>
        <FormField name="name" label={W.name} hint={W.nameHint} required className="sm:col-span-2">
          <Input maxLength={160} autoComplete="off" defaultValue={bought.name.slice(0, 160)} />
        </FormField>
        <FormField name="code" label={W.code}>
          <Input maxLength={60} autoComplete="off" />
        </FormField>
        <FormField name="place" label={W.place}>
          <Input maxLength={120} autoComplete="off" />
        </FormField>
        {branches.length > 0 ? (
          <FormField name="branch" label={W.branch}>
            <Select defaultValue="">
              <option value="">{W.noBranch}</option>
              {options(branches)}
            </Select>
          </FormField>
        ) : null}
        <FormField
          name="cost"
          label={W.costOf(main)}
          hint={W.costHint(show.money(bought.open, main))}
          required
        >
          <Input {...amount} {...typed("cost")} />
        </FormField>
        <FormField name="bought_on" label={W.boughtOn} hint={W.boughtHint} required>
          <Input type="date" defaultValue={bought.day} max={bought.day} />
        </FormField>
        <FormField name="loses" label={W.loses} required>
          <Select value={loses} onChange={(e) => setLoses(e.target.value)}>
            <option value="yes">{W.losing.yes}</option>
            <option value="no">{W.losing.no}</option>
          </Select>
        </FormField>
        {loses === "yes" ? (
          <>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-end gap-x-4 sm:col-span-2 sm:max-w-md">
              <FormField name="long" label={W.howLong} required>
                <Input inputMode="numeric" maxLength={4} autoComplete="off" {...typed("long")} />
              </FormField>
              <FormField name="unit" label={W.unit} required>
                <Select {...typed("unit")}>
                  <option value="years">{W.units.years}</option>
                  <option value="months">{W.units.months}</option>
                </Select>
              </FormField>
              <p className="col-span-2 mt-1.5 text-sm text-muted">{W.howLongHint}</p>
            </div>
            <FormField name="end" label={W.end(main)} hint={W.endHint}>
              <Input {...amount} {...typed("end")} />
            </FormField>
            <FormField name="first" label={W.first} required>
              <Input type="month" min={bought.day.slice(0, 7)} {...typed("first")} />
            </FormField>
          </>
        ) : null}
        {lostBefore > 0 ? (
          <FormField
            name="before"
            label={W.before(main)}
            hint={W.beforeHint(show.money(lostBefore, main))}
          >
            <Input {...amount} {...typed("before")} />
          </FormField>
        ) : null}
        <FormField name="note" label={W.note} className="sm:col-span-2">
          <Textarea rows={2} maxLength={1000} />
        </FormField>
        <div className="flex flex-col gap-4 border-t border-border pt-5 sm:col-span-2">
          <p role="status" className="font-medium empty:hidden">
            {loses === "yes" && known
              ? W.preview(
                  show.money(Math.round(rest / months), main),
                  show.month(day(0)),
                  show.month(day(months - 1)),
                )
              : ""}
          </p>
          <div>
            <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
              {W.save}
            </SubmitButton>
          </div>
        </div>
      </div>
    </ActionForm>
  );
}

/** The fields to change something on the list, inside a dialog. */
export function ChangeThingFields({
  thing,
  branches,
  main,
}: {
  thing: {
    id: string;
    name: string;
    code: string;
    place: string;
    note: string;
    branch: string;
    end: string;
    months: string;
    revision: number;
  };
  branches: Choice[];
  main: string;
}) {
  return (
    <>
      <input type="hidden" name="id" value={thing.id} />
      <input type="hidden" name="revision" value={thing.revision} />
      <FormField name="name" label={W.name} required>
        <Input maxLength={160} autoComplete="off" defaultValue={thing.name} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="code" label={W.code}>
          <Input maxLength={60} autoComplete="off" defaultValue={thing.code} />
        </FormField>
        <FormField name="place" label={W.place}>
          <Input maxLength={120} autoComplete="off" defaultValue={thing.place} />
        </FormField>
        <AmountField name="end" label={W.end(main)} value={thing.end} required={false} />
        <FormField name="months" label={W.monthsLeft}>
          <Input inputMode="numeric" maxLength={4} autoComplete="off" defaultValue={thing.months} />
        </FormField>
      </div>
      <p className="-mt-2 text-sm text-muted">{W.monthsLeftHint}</p>
      {branches.length > 0 ? (
        <FormField name="branch" label={W.branch}>
          <Select defaultValue={thing.branch}>
            <option value="">{W.noBranch}</option>
            {options(branches)}
          </Select>
        </FormField>
      ) : (
        <input type="hidden" name="branch" value={thing.branch} />
      )}
      <FormField name="note" label={W.note}>
        <Textarea rows={2} maxLength={1000} defaultValue={thing.note} />
      </FormField>
    </>
  );
}
