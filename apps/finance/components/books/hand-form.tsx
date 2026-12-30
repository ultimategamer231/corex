"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useMemo, useState } from "react";
import { writeEntry } from "@/app/(app)/journal/actions";
import { ActionForm, FormField, SubmitButton, useFormResult } from "@/components/action-form";
import { CARD } from "@/components/card";
import { type Field, Rows } from "@/components/starting/rows";
import { State } from "@/components/state";
import { emptyHandLine, type HandLine, handWork } from "@/lib/hand-entry";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.closing.hand;
type Kind = "normal" | "year_end";
const line = (key: string): HandLine => ({ key, account: "", debit: "", credit: "", memo: "" });

const FIELDS = (accounts: { value: string; label: string }[]): Field<HandLine>[] => [
  { name: "account", label: W.account, options: accounts, width: "lg:flex-1" },
  { name: "debit", label: W.debit, type: "amount", width: "lg:w-36" },
  { name: "credit", label: W.credit, type: "amount", width: "lg:w-36" },
  { name: "memo", label: W.note, width: "max-lg:col-span-2 lg:w-56" },
];

/** What no document says, with as many lines as it needs; both sides have to be equal (FIN-11). */
export function HandForm({
  id,
  kind: startKind,
  date,
  year,
  memo,
  lines: startLines,
  accounts,
  years,
  main,
  country,
}: {
  id: string;
  kind: Kind;
  date: string;
  /** The last day of the year it is for. */
  year: string | undefined;
  memo: string;
  lines: HandLine[];
  accounts: { value: string; label: string }[];
  years: { day: string; name: string }[];
  main: string;
  country: string;
}) {
  const [kind, setKind] = useState<Kind>(startKind);
  const [lines, setLines] = useState<HandLine[]>(
    startLines.length > 0 ? startLines : [line("first-1"), line("first-2")],
  );
  const [checked, setChecked] = useState(false);
  const show = useMemo(() => showFor(country), [country]);
  const fields = useMemo(() => FIELDS(accounts), [accounts]);
  const work = useMemo(() => handWork(lines, main, country), [lines, main, country]);
  const off = work.debit - work.credit;
  const atYearEnd = kind === "year_end";
  return (
    <ActionForm action={writeEntry} resetOnSuccess={false} aria-label={W.new} className="gap-6">
      <input type="hidden" name="id" value={id} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(lines.filter((l) => !emptyHandLine(l)))}
      />
      <div
        className={`${CARD} grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6 xl:grid-cols-[1fr_14rem_2fr]`}
      >
        <FormField name="kind" label={W.kind} hint={W.kindHints[kind]} required>
          <Select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            <option value="normal">{W.kinds.normal}</option>
            <option value="year_end">{W.kinds.year_end}</option>
          </Select>
        </FormField>
        {atYearEnd ? (
          <FormField
            key="year"
            name="date"
            label={W.year}
            hint={years.length === 0 ? W.noYear : undefined}
            required
          >
            <Select defaultValue={years.some((y) => y.day === year) ? year : years[0]?.day}>
              {years.map((y) => (
                <option key={y.day} value={y.day}>
                  {W.yearUpTo(y.name, show.day(y.day))}
                </option>
              ))}
            </Select>
          </FormField>
        ) : (
          <FormField key="date" name="date" label={W.date} required>
            <Input type="date" defaultValue={date} />
          </FormField>
        )}
        <FormField name="memo" label={W.memo} required className="sm:col-span-2 xl:col-span-1">
          <Input maxLength={300} autoComplete="off" defaultValue={memo} />
        </FormField>
      </div>
      <section aria-labelledby="hand-lines" className="flex flex-col gap-3">
        <div>
          <h2 id="hand-lines" className="font-display text-[22px] font-bold">
            {W.lines}
          </h2>
          <p className="mt-1 max-w-[720px] text-muted">{W.amountsIn(main)}</p>
        </div>
        <Rows
          label={W.lines}
          rows={lines}
          fields={fields}
          problems={work.problems}
          checked={checked}
          onChange={setLines}
          make={line}
        />
      </section>
      <section aria-labelledby="hand-sides" className={`${CARD} max-w-xl p-4 sm:p-6`}>
        <h2 id="hand-sides" className="font-display text-[19px] font-bold">
          {W.sides}
        </h2>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-2 tabular-nums">
          <dt>{W.debit}</dt>
          <dd className="text-right font-semibold">{show.money(work.debit, main)}</dd>
          <dt>{W.credit}</dt>
          <dd className="text-right font-semibold">{show.money(work.credit, main)}</dd>
        </dl>
        <div role="status" className="mt-3 flex min-h-8 flex-wrap items-center gap-3">
          {work.debit + work.credit === 0 ? null : off === 0 ? (
            <State look="done">{W.equal}</State>
          ) : (
            <State look="wrong">{W.differ(show.money(Math.abs(off), main))}</State>
          )}
        </div>
        {atYearEnd ? null : (
          <label htmlFor="back" className="mt-2 flex min-h-11 items-start gap-3 py-1.5">
            <input
              id="back"
              type="checkbox"
              name="back"
              value="yes"
              className="mt-0.5 size-5 shrink-0 accent-primary"
            />
            <span>
              {W.back}
              <span className="block text-sm text-muted">{W.backHint}</span>
            </span>
          </label>
        )}
        <LinesError />
        <div className="mt-4">
          <SubmitButton
            variant="accent"
            size="lg"
            className="max-sm:w-full"
            disabled={atYearEnd && years.length === 0}
            onClick={() => setChecked(true)}
          >
            {atYearEnd ? W.send : W.save}
          </SubmitButton>
        </div>
      </section>
    </ActionForm>
  );
}

function LinesError() {
  const error = useFormResult().fieldErrors?.lines;
  return error ? (
    <p role="alert" className="mt-2 font-medium text-danger">
      {error}
    </p>
  ) : null;
}
