"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { useMemo, useState } from "react";
import { bookStart } from "@/app/(app)/starting-balances/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { State } from "@/components/state";
import { showFor } from "@/lib/show";
import { forInput } from "@/lib/amounts";
import {
  type Draft,
  emptyLine,
  emptyOpen,
  type LineRow,
  type OpenRow,
  type StartingContext,
  startingWork,
} from "@/lib/starting";
import { words } from "@/words";
import { FileButton } from "./file-button";
import { type Field, Rows } from "./rows";

const W = words.starting;
export type StartAccount = { id: string; label: string; currency: string | null };

export function StartingForm({
  id,
  accounts,
  currencies,
  context,
  known,
  opening,
}: {
  id: string;
  accounts: StartAccount[];
  currencies: string[];
  context: StartingContext;
  /** What the cash boxes and banks started with, already in the books. */
  known: LineRow[];
  /** Takes the difference, if a person asks for it. */
  opening?: StartAccount;
}) {
  const { main, country } = context;
  const line = (key: string): LineRow => ({
    key,
    account: "",
    currency: main,
    debit: "",
    credit: "",
    worth: "",
  });
  const invoice = (key: string): OpenRow => ({
    key,
    name: "",
    number: "",
    date: "",
    due: "",
    currency: main,
    amount: "",
  });
  const [draft, setDraft] = useState<Draft>(() => ({
    lines: known.length > 0 ? known : [line("first-1"), line("first-2")],
    open: [],
    worths: {},
  }));
  const [checked, setChecked] = useState(false);
  const work = useMemo(() => startingWork(draft, context), [draft, context]);
  const show = useMemo(() => showFor(country), [country]);

  const several = currencies.length > 1;
  const fixed = useMemo(() => new Map(accounts.map((a) => [a.id, a.currency])), [accounts]);
  const currencyChoices = currencies.map((c) => ({ value: c, label: c }));
  const setLines = (lines: LineRow[]) =>
    setDraft((d) => ({
      ...d,
      // A cash box has its own currency.
      lines: lines.map((l) => {
        const currency = fixed.get(l.account) ?? l.currency;
        return currency === l.currency && !(l.account && l.unknown)
          ? l
          : { ...l, currency, unknown: l.account ? undefined : l.unknown };
      }),
    }));
  const lineFields: Field<LineRow>[] = [
    {
      name: "account",
      label: W.account,
      options: accounts.map((a) => ({ value: a.id, label: a.label })),
      width: "lg:flex-1",
    },
    ...(several
      ? [
          {
            name: "currency",
            label: W.currency,
            options: currencyChoices,
            width: "lg:w-28",
          } as const,
        ]
      : []),
    { name: "debit", label: W.debit, type: "amount", width: "lg:w-36" },
    { name: "credit", label: W.credit, type: "amount", width: "lg:w-36" },
    {
      name: "worth",
      label: W.worth(main),
      type: "amount",
      width: "lg:w-36",
      show: (l) => l.currency !== main,
    },
  ];
  const openFields: Field<OpenRow>[] = [
    { name: "name", label: W.customer, width: "lg:flex-1 max-lg:col-span-2" },
    { name: "number", label: W.number, width: "lg:w-32" },
    { name: "date", label: W.date, type: "date", width: "lg:w-40" },
    { name: "due", label: W.due, type: "date", width: "lg:w-40" },
    ...(several
      ? [
          {
            name: "currency",
            label: W.currency,
            options: currencyChoices,
            width: "lg:w-28",
          } as const,
        ]
      : []),
    { name: "amount", label: W.amount, type: "amount", width: "lg:w-36" },
  ];

  const off = work.debit - work.credit;
  const count = work.problems.size;
  return (
    <ActionForm action={bookStart} resetOnSuccess={false} aria-label={W.title} className="gap-8">
      <input type="hidden" name="id" value={id} />
      <input
        type="hidden"
        name="draft"
        value={JSON.stringify({
          ...draft,
          lines: draft.lines.filter((l) => !emptyLine(l)),
          open: draft.open.filter((o) => !emptyOpen(o)),
        })}
      />
      <section aria-labelledby="start-lines" className="flex flex-col gap-3">
        <div>
          <h2 id="start-lines" className="font-display text-[22px] font-bold">
            {W.balances}
          </h2>
          <p className="mt-1 max-w-[720px] text-muted">{W.balancesAbout}</p>
        </div>
        <FileButton
          what="lines"
          label={W.balances}
          onLines={(rows) => {
            setLines(rows);
            setChecked(true);
          }}
        />
        <Rows
          label={W.balances}
          rows={draft.lines}
          fields={lineFields}
          problems={work.problems}
          checked={checked}
          onChange={setLines}
          make={line}
          note={(l) =>
            l.unknown && !l.account ? <p className="mb-1.5 font-medium">{l.unknown}</p> : null
          }
        />
      </section>

      <section aria-labelledby="start-open" className="flex flex-col gap-3">
        <div>
          <h2 id="start-open" className="font-display text-[22px] font-bold">
            {W.open}
          </h2>
          <p className="mt-1 max-w-[720px] text-muted">
            {W.openAbout} {draft.open.length === 0 ? W.openNone : null}
          </p>
        </div>
        <FileButton
          what="open"
          label={W.open}
          onOpen={(open) => {
            setDraft((d) => ({ ...d, open }));
            setChecked(true);
          }}
        />
        <Rows
          label={W.open}
          rows={draft.open}
          fields={openFields}
          problems={work.problems}
          checked={checked}
          onChange={(open) => setDraft((d) => ({ ...d, open }))}
          make={invoice}
        />
        {[...work.owed].map(([currency, minor]) =>
          currency === main ? (
            <p key={currency} className="font-medium">
              {W.together(show.money(minor, currency))}
            </p>
          ) : (
            <div key={currency} className="max-w-sm">
              <Label htmlFor={`worth-${currency}`}>
                {W.worthOpen(show.money(minor, currency), main)}
              </Label>
              <Input
                id={`worth-${currency}`}
                className="mt-1.5"
                inputMode="decimal"
                autoComplete="off"
                value={draft.worths[currency] ?? ""}
                aria-invalid={checked && work.problems.has(`worth_${currency}`) ? true : undefined}
                onChange={(e) => {
                  const worth = e.target.value;
                  setDraft((d) => ({ ...d, worths: { ...d.worths, [currency]: worth } }));
                }}
              />
              {checked && work.problems.has(`worth_${currency}`) ? (
                <p className="mt-1.5 text-sm font-medium text-danger">{W.errors.worth}</p>
              ) : null}
            </div>
          ),
        )}
      </section>

      <section aria-labelledby="start-sides" className={`${CARD} max-w-xl p-4 sm:p-6`}>
        <h2 id="start-sides" className="font-display text-[19px] font-bold">
          {W.sides}
        </h2>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-2 tabular-nums">
          <dt>{W.debit}</dt>
          <dd className="text-right font-semibold">{show.money(work.debit, main)}</dd>
          <dt>{W.credit}</dt>
          <dd className="text-right font-semibold">{show.money(work.credit, main)}</dd>
        </dl>
        <div role="status" className="mt-3 flex min-h-8 flex-wrap items-center gap-3">
          {work.lines.length === 0 ? null : off === 0 ? (
            <State look="done">{W.equal}</State>
          ) : (
            <State look="wrong">{W.differ(show.money(Math.abs(off), main))}</State>
          )}
          {count > 0 ? <span className="text-danger">{W.problems(count)}</span> : null}
        </div>
        {off !== 0 && opening ? (
          <Button
            type="button"
            variant="secondary"
            className="mt-3 h-auto py-2 text-left whitespace-normal"
            onClick={() =>
              setLines([
                ...draft.lines.filter((l) => !emptyLine(l)),
                {
                  ...line(`rest-${draft.lines.length}`),
                  account: opening.id,
                  [off > 0 ? "credit" : "debit"]: forInput(Math.abs(off), main, country),
                },
              ])
            }
          >
            {W.fill(opening.label)}
          </Button>
        ) : null}
        <div className="mt-5">
          <SubmitButton
            variant="accent"
            size="lg"
            className="max-sm:w-full"
            onClick={() => setChecked(true)}
          >
            {W.save}
          </SubmitButton>
        </div>
      </section>
    </ActionForm>
  );
}
