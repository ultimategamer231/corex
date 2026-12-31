"use client";

import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { useId, useMemo, useState } from "react";
import { saveCount } from "@/app/(app)/stock/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { FieldError } from "@/components/money/fields";
import { decimalOf } from "@/lib/amounts";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.stock;
const C = W.counts;
export type Countable = {
  id: string;
  name: string;
  code: string | null;
  unit: string | null;
  /** What the list says now. */
  quantity: number;
};

/**
 * What stands on the shelf, beside what the list says. Ten items at a time; what was typed on
 * another page stays. An item left empty was not counted.
 */
export function StockCountForm({
  id,
  goods,
  country,
  today,
}: {
  id: string;
  goods: Countable[];
  country: string;
  today: string;
}) {
  const search = useId();
  const show = useMemo(() => showFor(country), [country]);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const wanted = name.trim().toLowerCase();
  const list = goods.filter((g) =>
    [g.name, g.code ?? ""].some((text) => text.toLowerCase().includes(wanted)),
  );
  const { first, ...pages } = useLocalPages(list.length);
  const filled = goods.filter((g) => typed[g.id]?.trim());
  return (
    <ActionForm
      action={saveCount}
      work="stock_count"
      resetOnSuccess={false}
      aria-label={C.form}
      className="max-w-3xl"
    >
      <input type="hidden" name="id" value={id} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(
          filled.map((g) => ({ item: g.id, name: g.name, counted: typed[g.id] ?? "" })),
        )}
      />
      <div className={cn(CARD, "overflow-hidden")}>
        <div className="grid gap-4 p-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:p-6">
          <FormField name="date" label={C.day} required>
            <Input type="date" defaultValue={today} max={today} />
          </FormField>
          {goods.length > 10 ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={search}>{W.search}</Label>
              <Input
                id={search}
                type="search"
                autoComplete="off"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  pages.setPage(1);
                }}
              />
            </div>
          ) : null}
        </div>
        <div
          aria-hidden="true"
          className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3 border-b border-border-strong px-4 pb-2.5 text-[13px] font-semibold text-muted sm:grid-cols-[minmax(0,1fr)_7rem_7.5rem_8rem] sm:px-6"
        >
          <span>{C.item}</span>
          <span className="text-right max-sm:hidden">{C.inList}</span>
          <span className="text-right">{C.counted}</span>
          <span className="max-sm:hidden">{C.difference}</span>
        </div>
        {list.length === 0 ? <p className="px-4 py-5 text-muted sm:px-6">{W.noneHere}</p> : null}
        <ul className="divide-y divide-border">
          {list.slice(first, first + 10).map((g) => {
            const text = typed[g.id] ?? "";
            const counted = text.trim() ? decimalOf(text, country, 4) : null;
            const off = counted === null ? null : Number(counted) - g.quantity;
            return (
              <li
                key={g.id}
                className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-center gap-3 px-4 py-2 sm:grid-cols-[minmax(0,1fr)_7rem_7.5rem_8rem] sm:px-6"
              >
                <p className="min-w-0 break-words">
                  <span className="font-medium">{g.name}</span>
                  <span className="block text-sm text-muted">
                    {[g.code, g.unit].filter(Boolean).join(", ")}
                    <span className="sm:hidden">
                      {g.code || g.unit ? ". " : null}
                      {`${C.inList}: ${show.figure(g.quantity)}`}
                    </span>
                  </span>
                </p>
                <span className="text-right tabular-nums max-sm:hidden">
                  {show.figure(g.quantity)}
                </span>
                <Input
                  aria-label={C.countedOf(g.name)}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={16}
                  value={text}
                  onChange={(e) => setTyped({ ...typed, [g.id]: e.target.value })}
                  className="text-right tabular-nums"
                />
                <Difference off={off} show={show} />
              </li>
            );
          })}
        </ul>
        <div className="flex min-h-13 flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-4 py-1 sm:px-6">
          <p role="status" className="text-sm text-ink-soft">
            {C.filled(filled.length)}
          </p>
          <LocalPages label={C.form} {...pages} />
        </div>
        <div className="flex flex-col gap-5 border-t border-border p-4 sm:p-6">
          <FormField name="note" label={C.note} hint={C.noteHint}>
            <Textarea rows={2} maxLength={1000} />
          </FormField>
          <div>
            <FieldError name="lines" />
            <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
              {C.save}
            </SubmitButton>
          </div>
        </div>
      </div>
    </ActionForm>
  );
}

function Difference({ off, show }: { off: number | null; show: ReturnType<typeof showFor> }) {
  const round = off === null ? null : Math.round(off * 1e4) / 1e4;
  return (
    <span
      className={cn(
        "text-sm font-medium max-sm:col-span-2 max-sm:empty:hidden",
        round === 0 ? "text-muted" : "text-ink",
      )}
    >
      {round === null
        ? ""
        : round === 0
          ? C.same
          : round > 0
            ? C.more(show.figure(round))
            : C.less(show.figure(-round))}
    </span>
  );
}
