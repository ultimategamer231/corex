"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import Link from "next/link";
import type * as React from "react";
import { useMemo, useState } from "react";
import { saveRun } from "@/app/(app)/paying/actions";
import { ActionForm, FormField, SubmitButton, useFormResult } from "@/components/action-form";
import { CARD, CardHead } from "@/components/card";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { type Choice, options } from "@/components/money/options";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { forInput, minorOf } from "@/lib/amounts";
import { type KeptRule, keptPart } from "@/lib/kept-part";
import { PAGE_ROWS } from "@/lib/pages";
import type { Payable, PayableBill, PayableSalary } from "@/lib/paying";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.paying;
const K = words.kept;
const BOX = "size-5 shrink-0 accent-primary";

/** Which bills and salaries one run pays. Choices stay when somebody turns a page of a list. */
export function RunForm({
  id,
  revision,
  account,
  country,
  day: firstDay,
  note,
  costs,
  category,
  bills,
  salaries,
  chosen,
  slips,
  taxes = [],
  keeps = true,
}: {
  id: string;
  /** The version that is being changed. */
  revision?: number;
  account: { id: string; currency: string };
  country: string;
  day: string;
  note?: string;
  costs: Choice[];
  category: string;
  bills: PayableBill[];
  salaries: PayableSalary[];
  /** Bills with the amount to pay, in the smallest unit. */
  chosen: Record<string, number>;
  slips: string[];
  /** The kinds of tax that are kept back from suppliers, and whether this run does it. */
  taxes?: KeptRule[];
  keeps?: boolean;
}) {
  const { currency } = account;
  const show = useMemo(() => showFor(country), [country]);
  const [day, setDay] = useState(firstDay);
  const typed = (minor: number) => forInput(minor, currency, country);
  const [parts, setParts] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(chosen).map(([b, minor]) => [b, typed(minor)])),
  );
  const [keep, setKeep] = useState(keeps);
  const [people, setPeople] = useState(() => new Set(slips));
  const billPages = useLocalPages(bills.length);
  const salaryPages = useLocalPages(salaries.length);

  const due = bills.filter((b) => b.ready === "yes" && b.due !== null && b.due <= day);
  const free = salaries.filter((s) => s.ready === "yes");
  const amounts = Object.entries(parts).map(([b, text]) => ({
    bill: b,
    amount: text,
    minor: minorOf(text, currency, country) ?? 0,
  }));
  // What stays back of a bill, when the supplier has a usual tax (FIN-99).
  const ruleOf = (b: PayableBill) => (keep ? taxes.find((t) => t.id === b.kept) : undefined);
  const backOf = (b: PayableBill) => {
    const rule = ruleOf(b);
    const minor = minorOf(parts[b.id] ?? "", currency, country);
    return rule && minor ? keptPart(rule, b, minor).tax : 0;
  };
  const back = bills.reduce((sum, b) => sum + backOf(b), 0);
  const paidOut = salaries.filter((s) => people.has(s.id));
  const total =
    amounts.reduce((sum, a) => sum + a.minor, 0) -
    back +
    paidOut.reduce((sum, s) => sum + s.open, 0);
  const count = amounts.length + paidOut.length;
  const uses = [
    ...bills.flatMap((b) => {
      const amount = parts[b.id];
      const tax = ruleOf(b)?.id;
      return amount === undefined ? [] : [{ bill: b.id, amount, ...(tax ? { tax } : {}) }];
    }),
    ...paidOut.map((s) => ({ payslip: s.id })),
  ];
  const toggleBill = (b: PayableBill, on: boolean) =>
    setParts(({ [b.id]: _old, ...rest }) => (on ? { ...rest, [b.id]: typed(b.open) } : rest));

  return (
    <ActionForm
      action={saveRun}
      resetOnSuccess={false}
      aria-label={revision ? W.change : W.add}
      className="gap-5"
    >
      <input type="hidden" name="id" value={id} />
      {revision ? <input type="hidden" name="revision" value={revision} /> : null}
      <input type="hidden" name="account" value={account.id} />
      <input type="hidden" name="uses" value={JSON.stringify(uses)} />
      <div className={`${CARD} grid gap-4 p-4 sm:grid-cols-2 sm:p-6`}>
        <FormField name="day" label={W.day} required>
          <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </FormField>
        <FormField name="note" label={W.note} hint={W.noteHint}>
          <Input maxLength={300} autoComplete="off" defaultValue={note} />
        </FormField>
        {bills.some((b) => taxes.some((t) => t.id === b.kept)) ? (
          <div className="sm:col-span-2">
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                className={BOX}
                checked={keep}
                onChange={(e) => setKeep(e.target.checked)}
              />
              {K.inRun}
            </label>
            <p className="text-sm text-muted">{K.inRunAbout}</p>
          </div>
        ) : null}
        {paidOut.some((s) => s.old) ? (
          <FormField name="category" label={W.category} required>
            <Select defaultValue={category}>
              <option value="">{W.chooseCategory}</option>
              {options(costs)}
            </Select>
          </FormField>
        ) : null}
      </div>

      <TableScroll
        label={W.bills}
        head={
          <CardHead id="run-bills" title={W.bills} line>
            {due.length > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setParts((now) => ({
                    ...Object.fromEntries(due.map((b) => [b.id, typed(b.open)])),
                    ...now,
                  }))
                }
              >
                {W.chooseDue}
              </Button>
            ) : null}
          </CardHead>
        }
        foot={<PagesRow label={W.bills} {...billPages} />}
      >
        {bills.length === 0 ? (
          <p className="px-4 py-5 text-muted sm:px-6">{W.billsNone(currency)}</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{W.bill}</Th>
                <Th className="@max-xl:hidden">{W.payBy}</Th>
                <Th numeric className="@max-xl:hidden">
                  {W.open}
                </Th>
                <Th numeric>{W.pay}</Th>
              </tr>
            </thead>
            <tbody>
              {bills.slice(billPages.first, billPages.first + PAGE_ROWS).map((b) => {
                const name = `${b.who}, ${b.name}`;
                const text = parts[b.id];
                const minor = text === undefined ? null : minorOf(text, currency, country);
                const wrong =
                  text === undefined
                    ? null
                    : minor === null
                      ? W.errors.amount
                      : minor > b.open
                        ? W.errors.tooMuch
                        : null;
                return (
                  <tr key={b.id}>
                    <Td>
                      <Pick
                        item={b}
                        on={text !== undefined}
                        label={W.choose(name)}
                        onChange={(on) => toggleBill(b, on)}
                      >
                        {b.name}
                        <span className="block @xl:hidden">
                          {[b.due ? show.day(b.due) : "", show.money(b.open, currency)]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      </Pick>
                    </Td>
                    <Td className="whitespace-nowrap @max-xl:hidden">
                      {b.due ? show.day(b.due) : ""}
                    </Td>
                    <Td numeric className="@max-xl:hidden">
                      {show.money(b.open, currency)}
                    </Td>
                    <Td numeric>
                      {text === undefined ? null : (
                        <>
                          <Input
                            aria-label={W.part(name)}
                            inputMode="decimal"
                            autoComplete="off"
                            className="ml-auto w-32 text-right"
                            value={text}
                            aria-invalid={wrong ? true : undefined}
                            aria-describedby={wrong ? `wrong-${b.id}` : undefined}
                            onChange={(e) =>
                              setParts((now) => ({ ...now, [b.id]: e.target.value }))
                            }
                          />
                          {!wrong && backOf(b) > 0 ? (
                            <span className="mt-0.5 block text-sm text-muted">
                              {K.less(show.money(backOf(b), currency))}
                            </span>
                          ) : null}
                          {wrong ? (
                            <span id={`wrong-${b.id}`} className="block text-sm text-danger">
                              {wrong}
                            </span>
                          ) : null}
                        </>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </TableScroll>

      <TableScroll
        label={W.salaries}
        head={
          <CardHead id="run-salaries" title={W.salaries} line>
            {free.length > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPeople(new Set(free.map((s) => s.id)))}
              >
                {W.chooseSalaries}
              </Button>
            ) : null}
          </CardHead>
        }
        foot={<PagesRow label={W.salaries} {...salaryPages} />}
      >
        {salaries.length === 0 ? (
          <p className="px-4 py-5 text-muted sm:px-6">{W.salariesNone}</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{W.employee}</Th>
                <Th numeric>{W.pay}</Th>
              </tr>
            </thead>
            <tbody>
              {salaries.slice(salaryPages.first, salaryPages.first + PAGE_ROWS).map((s) => (
                <tr key={s.id}>
                  <Td>
                    <Pick
                      item={s}
                      on={people.has(s.id)}
                      label={W.choose(`${s.who}, ${show.month(s.month)}`)}
                      onChange={(on) =>
                        setPeople((now) => {
                          const next = new Set(now);
                          if (on) next.add(s.id);
                          else next.delete(s.id);
                          return next;
                        })
                      }
                    >
                      {show.month(s.month)}
                    </Pick>
                  </Td>
                  <Td numeric className="font-semibold">
                    {show.money(s.open, currency)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </TableScroll>

      <div
        className={`${CARD} sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 p-4 max-md:bottom-[calc(4rem+env(safe-area-inset-bottom))] sm:px-6`}
      >
        <div role="status">
          <p className="text-sm text-muted">{W.sum(count)}</p>
          <p className="font-display text-2xl font-bold tabular-nums">
            {show.money(total, currency)}
          </p>
          <UsesError />
        </div>
        <div className="flex flex-wrap gap-2.5">
          {count > 0 ? (
            <Button
              variant="ghost"
              onClick={() => {
                setParts({});
                setPeople(new Set());
              }}
            >
              {W.clear}
            </Button>
          ) : null}
          <SubmitButton variant="accent" pendingLabel={W.preparing}>
            {revision ? W.again : W.prepare}
          </SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}

function UsesError() {
  const error = useFormResult().fieldErrors?.uses;
  return error ? <p className="text-sm font-medium text-danger">{error}</p> : null;
}

function PagesRow({
  first: _first,
  ...pages
}: { label: string } & ReturnType<typeof useLocalPages>) {
  return pages.pages > 1 ? (
    <div className="flex justify-end border-t border-border px-2 py-1.5 sm:px-4">
      <LocalPages {...pages} />
    </div>
  ) : null;
}

/** A box to tick beside a name. Who has no confirmed payment details cannot be chosen yet. */
function Pick({
  item,
  on,
  label,
  onChange,
  children,
}: {
  item: Payable;
  on: boolean;
  label: string;
  onChange: (on: boolean) => void;
  children: React.ReactNode;
}) {
  const ready = item.ready === "yes";
  return (
    <div className="flex items-start gap-3">
      <label className="-m-2 inline-flex min-h-11 min-w-11 items-start justify-center p-2 pt-3">
        <input
          type="checkbox"
          className={BOX}
          checked={on}
          disabled={!ready}
          aria-label={label}
          onChange={(e) => onChange(e.target.checked)}
        />
      </label>
      <div className="min-w-0 py-1">
        <span className="font-semibold break-words">{item.who}</span>
        <span className="block text-sm text-muted">{children}</span>
        {ready ? null : (
          <span className="block text-sm">
            <span className="font-medium text-warning">
              {item.ready === "waits" ? W.detailsWait : W.noDetails}
            </span>{" "}
            <Link
              href={item.ready === "waits" ? "/paying/details" : item.whoHref}
              className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px]"
            >
              {item.ready === "waits" ? W.details.title : W.addDetails}
              <span className="sr-only">: {item.who}</span>
            </Link>
          </span>
        )}
      </div>
    </div>
  );
}
