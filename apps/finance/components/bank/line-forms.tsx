"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { useMemo, useState } from "react";
import { enterLine, leaveOut, matchLine } from "@/app/(app)/accounts/bank-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { AmountField, type MoneyPlace, PlaceOptions, RateInput } from "@/components/money/fields";
import { type Choice, options } from "@/components/money/options";
import { PAGE_ROWS } from "@/lib/pages";
import { type Show, showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.bank;
type Entry = { key: string; name: string; day: string; amount: number };
type Paper = { id: string; name: string; open: number };
type Way = "pick" | "enter" | "paper" | "move" | "leave";
type Props = {
  id: string;
  account: { id: string; currency: string };
  line: { id: string; amount: number; text: string };
  main: string;
  country: string;
  entries: Entry[];
  /** Other open lines of the bank, the nearest first. */
  others: Entry[];
  /** Chosen already, because they look like it. */
  picked: string[];
  /** The fields of a suggestion. */
  start: Record<string, string>;
  categories: Choice[];
  /** What a difference can be; `usual` is the charge of a bank. */
  differences: { in: Choice[]; out: Choice[]; usual: string };
  people: Choice[];
  places: MoneyPlace[];
  papers: Paper[];
};

/** Everything a line can be, one below the other: choose one, and its form opens beside it. */
export function LineForms(props: Props) {
  const { line, papers, start } = props;
  const side = line.amount > 0 ? "in" : "out";
  const [way, setWay] = useState<Way>(
    start.as === "invoice" || start.as === "bill"
      ? "paper"
      : start.as === "money"
        ? "enter"
        : props.picked.length
          ? "pick"
          : "enter",
  );
  const ways: [Way, string, string][] = [
    ["pick", W.pick, W.pickAbout],
    ["enter", W.enter, side === "in" ? W.enterIn : W.enterOut],
    ...(papers.length > 0
      ? ([["paper", W.papers[side], W.papersAbout[side]]] as [Way, string, string][])
      : []),
    ...(props.places.length > 0
      ? ([["move", W.move, side === "in" ? W.moveIn : W.moveOut]] as [Way, string, string][])
      : []),
    ["leave", W.leaveOut, W.leaveOutAbout],
  ];
  const Form = {
    pick: PickForm,
    enter: EnterForm,
    paper: PaperForm,
    move: MoveForm,
    leave: LeaveForm,
  }[way];
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <fieldset className={cn(CARD, "divide-y divide-border overflow-hidden")}>
        <legend className="sr-only">{W.lineTitle}</legend>
        {ways.map(([value, label, about]) => (
          <label
            key={value}
            htmlFor={`way-${value}`}
            className="grid cursor-pointer grid-cols-[auto_1fr] gap-x-3 px-4 py-3 transition-colors hover:bg-surface has-checked:bg-tint has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ring"
          >
            <input
              id={`way-${value}`}
              type="radio"
              name="way"
              value={value}
              checked={way === value}
              onChange={() => setWay(value)}
              className="mt-0.5 size-5 shrink-0 accent-primary"
            />
            <span className="leading-snug font-semibold">{label}</span>
            <span className="col-start-2 text-sm text-ink-soft">{about}</span>
          </label>
        ))}
      </fieldset>
      <Form key={way} {...props} />
    </div>
  );
}

/** The sheet around each form. When it is saved, the list opens again. */
function Sheet({
  props,
  action,
  label,
  button,
  disabled,
  children,
}: {
  props: Props;
  action: typeof enterLine;
  label: string;
  button: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <ActionForm
      action={action}
      resetOnSuccess={false}
      aria-label={label}
      onSuccess={() => router.push(`/accounts/${props.account.id}/match`)}
      className={cn(CARD, "max-w-3xl p-4 sm:p-6")}
    >
      <input type="hidden" name="id" value={props.id} />
      <input type="hidden" name="line" value={props.line.id} />
      {children}
      <div>
        <SubmitButton
          variant="accent"
          disabled={disabled}
          pendingLabel={W.matching}
          className="max-sm:w-full"
        >
          {button}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
const useShow = (country: string): Show => useMemo(() => showFor(country), [country]);

/** Rows to tick, ten at a time. */
function PickList({
  label,
  list,
  chosen,
  onChange,
  currency,
  show,
}: {
  label: string;
  list: Entry[];
  chosen: Set<string>;
  onChange: (chosen: Set<string>) => void;
  currency: string;
  show: Show;
}) {
  const { first, ...pages } = useLocalPages(list.length);
  return (
    <>
      <ul className="-mx-4 divide-y divide-border border-y border-border sm:-mx-6">
        {list.slice(first, first + PAGE_ROWS).map((e) => (
          <li key={e.key}>
            <label className="flex min-h-13 cursor-pointer items-center gap-3 px-4 py-2 hover:bg-surface has-checked:bg-tint sm:px-6">
              <input
                type="checkbox"
                checked={chosen.has(e.key)}
                onChange={(event) => {
                  const next = new Set(chosen);
                  if (event.target.checked) next.add(e.key);
                  else next.delete(e.key);
                  onChange(next);
                }}
                className="size-5 shrink-0 accent-primary"
              />
              <span className="min-w-0 flex-1">
                <span className="block break-words">{e.name}</span>
                <span className="block text-sm text-muted">{show.day(e.day)}</span>
              </span>
              <span className="font-semibold whitespace-nowrap tabular-nums">
                {show.money(e.amount, currency)}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <LocalPages label={label} {...pages} />
    </>
  );
}
const total = (list: Entry[], chosen: Set<string>) =>
  list.reduce((sum, e) => (chosen.has(e.key) ? sum + e.amount : sum), 0);

function PickForm(props: Props) {
  const { entries, others, line, account, differences } = props;
  const show = useShow(props.country);
  const [chosen, setChosen] = useState(
    () => new Set(props.picked.filter((k) => entries.some((e) => e.key === k))),
  );
  const [lines, setLines] = useState(() => new Set<string>());
  const [more, setMore] = useState(false);
  const { currency } = account;
  const books = total(entries, chosen);
  const bank = line.amount + total(others, lines);
  const off = bank - books;
  const side = off > 0 ? "in" : "out";
  // A difference is entered for one line only: with several, they must make the amount by themselves.
  const enter = off !== 0 && lines.size === 0;
  if (entries.length === 0 && others.length === 0)
    return (
      <div className={cn(CARD, "max-w-3xl p-6")}>
        <p>{W.pickNone}</p>
      </div>
    );
  const value = JSON.stringify(
    [...chosen].map((k) => ({ entry: k.split(" ")[0], line: Number(k.split(" ")[1]) })),
  );
  return (
    <Sheet
      props={props}
      action={enter ? enterLine : matchLine}
      label={W.pick}
      button={enter && chosen.size > 0 ? W.matchWithDifference : W.matchChosen}
      disabled={chosen.size + lines.size === 0 || (off !== 0 && !enter)}
    >
      <input type="hidden" name="entries" value={value} />
      <input type="hidden" name="lines" value={JSON.stringify([...lines])} />
      <input type="hidden" name="account" value={account.id} />
      <input type="hidden" name="as" value="difference" />
      {entries.length > 0 ? (
        <PickList
          label={W.pick}
          list={entries}
          chosen={chosen}
          onChange={setChosen}
          currency={currency}
          show={show}
        />
      ) : (
        <p>{W.pickNone}</p>
      )}
      {others.length > 0 ? (
        <div>
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={more}
              aria-describedby="others-about"
              onChange={(e) => {
                setMore(e.target.checked);
                if (!e.target.checked) setLines(new Set());
              }}
              className="size-5 shrink-0 accent-primary"
            />
            {W.others}
          </label>
          <p id="others-about" className="pl-8 text-[15px] text-muted">
            {W.othersAbout}
          </p>
        </div>
      ) : null}
      {more ? (
        <PickList
          label={W.otherLines}
          list={others}
          chosen={lines}
          onChange={setLines}
          currency={currency}
          show={show}
        />
      ) : null}
      {chosen.size + lines.size > 0 ? (
        <p role="status" className="text-[15px]">
          {lines.size > 0 ? (
            <span className="block">{W.bankSum(show.money(bank, currency))}</span>
          ) : null}
          <span className="font-semibold">{W.chosen(show.money(books, currency))}</span>{" "}
          {off === 0
            ? W.fits
            : W.off(show.money(Math.abs(off), currency), Math.abs(books) > Math.abs(bank))}
        </p>
      ) : null}
      {chosen.size > 0 && enter ? (
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <FormField key={side} name="category_id" label={W.offIs} required>
            <Select defaultValue={side === "out" ? differences.usual : ""}>
              <option value="">{words.money.choose}</option>
              {options(differences[side])}
            </Select>
          </FormField>
          <RateInput main={props.main} currency={currency} />
        </div>
      ) : null}
    </Sheet>
  );
}

function EnterForm(props: Props) {
  const { line, start, account } = props;
  const [rule, setRule] = useState(false);
  return (
    <Sheet props={props} action={enterLine} label={W.enter} button={W.enterButton}>
      <input type="hidden" name="as" value="money" />
      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <FormField name="category_id" label={W.category} required>
          <Select defaultValue={start.category_id ?? ""}>
            <option value="">{words.money.choose}</option>
            {options(props.categories)}
          </Select>
        </FormField>
        <FormField name="contact" label={W.person}>
          <Select defaultValue={start.contact ?? ""}>
            <option value="">{W.nobody}</option>
            {options(props.people)}
          </Select>
        </FormField>
        <RateInput main={props.main} currency={account.currency} />
        <FormField name="memo" label={W.note} className="sm:col-span-2">
          <Input maxLength={500} autoComplete="off" defaultValue={start.memo ?? line.text} />
        </FormField>
      </div>
      {line.text ? (
        <div className="flex flex-col gap-3">
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              name="rule"
              checked={rule}
              onChange={(e) => setRule(e.target.checked)}
              className="size-5 shrink-0 accent-primary"
            />
            {W.rule}
          </label>
          {rule ? (
            <FormField name="rule_words" label={W.ruleWords} hint={W.ruleHint} required>
              {/* Dates and numbers in the text change every month. */}
              <Input
                maxLength={120}
                autoComplete="off"
                defaultValue={
                  line.text
                    .replace(/\S*\d\S*/g, " ")
                    .replace(/\s+/g, " ")
                    .trim() || line.text
                }
              />
            </FormField>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}

function PaperForm(props: Props) {
  const { line, papers, start, account } = props;
  const show = useShow(props.country);
  const side = line.amount > 0 ? "in" : "out";
  return (
    <Sheet props={props} action={enterLine} label={W.papers[side]} button={W.payButton}>
      <input type="hidden" name="as" value={side === "in" ? "invoice" : "bill"} />
      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <FormField name="document" label={W.paper[side]} required className="sm:col-span-2">
          <Select defaultValue={start.document ?? ""}>
            <option value="">{words.money.choose}</option>
            {papers.map((p) => (
              <option key={p.id} value={p.id}>
                {`${p.name}: ${W.openAmount(show.money(p.open, account.currency))}`}
              </option>
            ))}
          </Select>
        </FormField>
        <RateInput main={props.main} currency={account.currency} />
      </div>
    </Sheet>
  );
}

function MoveForm(props: Props) {
  const { line, places, account, main } = props;
  const [place, setPlace] = useState("");
  const [amount, setAmount] = useState("");
  const other = places.find((p) => p.id === place)?.currency ?? account.currency;
  return (
    <Sheet props={props} action={enterLine} label={W.move} button={W.enterButton}>
      <input type="hidden" name="as" value="move" />
      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <FormField
          name="account_id"
          label={line.amount > 0 ? W.moveIn : W.moveOut}
          required
          className="sm:col-span-2"
        >
          <Select value={place} onChange={(e) => setPlace(e.target.value)}>
            <PlaceOptions places={places} />
          </Select>
        </FormField>
        {other !== account.currency ? (
          <AmountField
            label={W.moveAmount(other)}
            currency={other}
            value={amount}
            onChange={setAmount}
          />
        ) : (
          <RateInput main={main} currency={account.currency} />
        )}
        <FormField name="memo" label={W.note} className="sm:col-span-2">
          <Input maxLength={500} autoComplete="off" defaultValue={line.text} />
        </FormField>
      </div>
    </Sheet>
  );
}

function LeaveForm(props: Props) {
  return (
    <Sheet props={props} action={leaveOut} label={W.leaveOut} button={W.leaveOutButton}>
      <p className="text-[15px] text-muted">{W.leaveOutAbout}</p>
      <FormField name="reason" label={W.reason} required>
        <Textarea rows={2} maxLength={500} />
      </FormField>
    </Sheet>
  );
}
