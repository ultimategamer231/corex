"use client";

import { Input } from "@corex/ui/components/input";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { booksOn, countCash } from "@/app/(app)/accounts/bank-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { AmountField, RateInput } from "@/components/money/fields";
import { Spinner } from "@/components/spinner";
import { forInput, priceOf } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.bank;

/** Notes and coins, or only the sum. The books are shown beside it, and a difference asks why. */
export function CountForm({
  id,
  account,
  currency,
  main,
  country,
  today,
  books: booksToday,
  pieces,
}: {
  id: string;
  account: string;
  currency: string;
  main: string;
  country: string;
  today: string;
  books: number;
  pieces: number[];
}) {
  const router = useRouter();
  const show = useMemo(() => showFor(country), [country]);
  const [day, setDay] = useState(today);
  const [books, setBooks] = useState(booksToday);
  const [asking, start] = useTransition();
  const [many, setMany] = useState<Record<number, string>>({});
  const [total, setTotal] = useState("");
  const [seen, setSeen] = useState(booksToday);
  // Somebody else entered something: the page came again with another balance.
  if (seen !== booksToday) {
    setSeen(booksToday);
    if (day === today) setBooks(booksToday);
  }

  const used = pieces.map((value) => ({ value, pieces: Number(many[value] ?? "") || 0 }));
  const counting = used.some((p) => p.pieces > 0);
  const typed = counting
    ? forInput(
        used.reduce((sum, p) => sum + p.value * p.pieces, 0),
        currency,
        country,
      )
    : total;
  const counted = typed.trim() === "" ? null : priceOf(typed, currency, country);
  const off = counted === null ? null : counted - books;
  return (
    <ActionForm
      action={async (previous, data) => {
        const result = await countCash(previous, data);
        if (result.status === "error" && !result.fieldErrors) {
          // The books changed in the meantime: show what they say now.
          const now = await booksOn(account, day);
          if (now !== null) setBooks(now);
          router.refresh();
        }
        return result;
      }}
      work="count"
      resetOnSuccess={false}
      aria-label={W.count}
      className="max-w-4xl"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="account" value={account} />
      <input type="hidden" name="seen" value={books} />
      {counting ? <input type="hidden" name="pieces" value={JSON.stringify(used)} /> : null}
      <div
        className={cn(
          "grid items-start gap-5",
          pieces.length > 0 && "lg:grid-cols-[22rem_minmax(0,1fr)]",
        )}
      >
        {pieces.length > 0 ? (
          <fieldset className={cn(CARD, "p-4 sm:p-6")}>
            <legend className="sr-only">{W.countPieces}</legend>
            <p aria-hidden="true" className="font-display text-[17px] font-bold">
              {W.countPieces}
            </p>
            <p className="text-[15px] text-muted">{W.countPiecesAbout}</p>
            <ul className="mt-3 divide-y divide-border">
              {used.map(({ value, pieces: n }) => (
                <li
                  key={value}
                  className="grid grid-cols-[1fr_5.5rem_1fr] items-center gap-3 py-1.5"
                >
                  <span className="font-medium">{show.money(value, currency)}</span>
                  <Input
                    aria-label={W.piece(show.money(value, currency))}
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={6}
                    value={many[value] ?? ""}
                    onChange={(e) =>
                      setMany({ ...many, [value]: e.target.value.replace(/\D/g, "") })
                    }
                    className="text-right tabular-nums"
                  />
                  <span className="text-right text-ink-soft tabular-nums">
                    {n > 0 ? show.amount(value * n, currency) : ""}
                  </span>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : null}
        <div className={cn(CARD, "grid gap-5 p-4 sm:p-6")}>
          <AmountField
            name="counted"
            label={W.countTotal}
            currency={currency}
            value={typed}
            onChange={(value) => {
              setMany({});
              setTotal(value);
            }}
          />
          <FormField name="day" label={W.countDay} required>
            <Input
              type="date"
              value={day}
              max={today}
              onChange={(e) => {
                const next = e.target.value;
                setDay(next);
                if (!next) return;
                start(async () => {
                  const then = await booksOn(account, next).catch(() => null);
                  if (then !== null) setBooks(then);
                });
              }}
            />
          </FormField>
          <div role="status">
            {asking ? (
              <Spinner className="text-primary" />
            ) : off === null ? null : (
              <div
                className={cn(
                  "flex items-start gap-3 rounded-[9px] px-4 py-3",
                  off === 0 ? "bg-tint text-primary" : "bg-warning-subtle text-warning",
                )}
              >
                {off === 0 ? (
                  <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                ) : (
                  <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                )}
                <div>
                  <p className="font-semibold">
                    {off === 0
                      ? W.countEqual
                      : off < 0
                        ? W.countLess(show.money(-off, currency))
                        : W.countMore(show.money(off, currency))}
                  </p>
                  <p className="text-[15px]">{`${W.booksSay} ${show.money(books, currency)}.`}</p>
                </div>
              </div>
            )}
          </div>
          {off ? (
            <>
              <FormField name="reason" label={W.countReason} hint={W.countReasonHint} required>
                <Textarea rows={2} maxLength={500} />
              </FormField>
              <RateInput main={main} currency={currency} />
            </>
          ) : null}
          <div>
            <SubmitButton variant="accent" size="lg" disabled={asking} className="max-sm:w-full">
              {W.countSave}
            </SubmitButton>
          </div>
        </div>
      </div>
    </ActionForm>
  );
}
