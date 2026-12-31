"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { useMemo, useState } from "react";
import { saveDelivery } from "@/app/(app)/stock/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { FieldError, RateInput } from "@/components/money/fields";
import { type Choice, options } from "@/components/money/options";
import { PAGE_ROWS } from "@/lib/pages";
import { showFor } from "@/lib/show";
import { words } from "@/words";
import { GoodsLines, type GoodsLine } from "./goods-lines";

const W = words.stock.deliveries;
const C = words.stock.changes;

type Common = { id: string; country: string; today: string };

/** The day, the paper of the driver and a note: the same with and without an order. */
function Fields({ today, children }: { today: string; children?: React.ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6">
      <FormField name="date" label={W.day} required>
        <Input type="date" defaultValue={today} max={today} />
      </FormField>
      <FormField name="paper" label={W.paper}>
        <Input maxLength={80} autoComplete="off" />
      </FormField>
      {children}
    </div>
  );
}
const Save = () => (
  <div className="flex flex-col gap-5 border-t border-border p-4 sm:p-6">
    <FormField name="note" label={W.note}>
      <Textarea rows={2} maxLength={1000} />
    </FormField>
    <div>
      <FieldError name="lines" />
      <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
        {W.save}
      </SubmitButton>
    </div>
  </div>
);

/** Ticks off what came of an order. What is still missing is filled in. */
export function DeliveryForm({
  id,
  country,
  today,
  order,
  lines,
}: Common & {
  order: string;
  lines: {
    id: string;
    name: string;
    unit: string | null;
    ordered: number;
    came: number;
    start: string;
  }[];
}) {
  const show = useMemo(() => showFor(country), [country]);
  const [now, setNow] = useState<Record<string, string>>(() =>
    Object.fromEntries(lines.map((l) => [l.id, l.start])),
  );
  const { first, ...pages } = useLocalPages(lines.length);
  const grid =
    "grid grid-cols-[minmax(0,1fr)_7rem] gap-3 px-4 sm:grid-cols-[minmax(0,1fr)_6rem_6.5rem_7.5rem] sm:px-6";
  return (
    <ActionForm
      action={saveDelivery}
      resetOnSuccess={false}
      aria-label={W.form}
      className="max-w-3xl"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="order" value={order} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(
          lines.map((l) => ({ order_line: l.id, name: l.name, quantity: now[l.id] ?? "" })),
        )}
      />
      <div className={cn(CARD, "overflow-hidden")}>
        <Fields today={today} />
        <div
          aria-hidden="true"
          className={cn(
            grid,
            "border-b border-border-strong pb-2.5 text-[13px] font-semibold text-muted",
          )}
        >
          <span>{W.item}</span>
          <span className="text-right max-sm:hidden">{W.ordered}</span>
          <span className="text-right max-sm:hidden">{W.before}</span>
          <span className="text-right">{W.now}</span>
        </div>
        <ul className="divide-y divide-border">
          {lines.slice(first, first + PAGE_ROWS).map((l) => (
            <li key={l.id} className={cn(grid, "items-center py-2")}>
              <p className="min-w-0 break-words">
                <span className="font-medium">{l.name}</span>
                <span className="block text-sm text-muted sm:hidden">
                  {`${W.ordered}: ${show.figure(l.ordered)}. ${W.before}: ${show.figure(l.came)}`}
                </span>
                {l.unit ? <span className="block text-sm text-muted">{l.unit}</span> : null}
              </p>
              <span className="text-right tabular-nums max-sm:hidden">
                {show.figure(l.ordered)}
              </span>
              <span className="text-right tabular-nums max-sm:hidden">{show.figure(l.came)}</span>
              <Input
                aria-label={W.nowOf(l.name)}
                inputMode="decimal"
                autoComplete="off"
                maxLength={16}
                value={now[l.id] ?? ""}
                onChange={(e) => setNow({ ...now, [l.id]: e.target.value })}
                className="text-right tabular-nums"
              />
            </li>
          ))}
        </ul>
        <div className="flex justify-end px-4 sm:px-6">
          <LocalPages label={W.came} {...pages} />
        </div>
        <Save />
      </div>
    </ActionForm>
  );
}

/** Goods nobody ordered in here: the office writes down who sent them and what they cost. */
export function FreeDeliveryForm({
  id,
  today,
  suppliers,
  goods,
  currencies,
  main,
}: Omit<Common, "country"> & {
  suppliers: Choice[];
  goods: Choice[];
  currencies: string[];
  main: string;
}) {
  const [currency, setCurrency] = useState(main);
  const [lines, setLines] = useState<GoodsLine[]>([{ key: 0, item: "", quantity: "", price: "" }]);
  return (
    <ActionForm
      action={saveDelivery}
      resetOnSuccess={false}
      aria-label={W.free}
      className="max-w-3xl"
    >
      <input type="hidden" name="id" value={id} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(
          lines.map((l) => ({
            item: l.item,
            quantity: l.quantity,
            price: l.price,
            name: goods.find((g) => g.id === l.item)?.name,
          })),
        )}
      />
      <div className={cn(CARD, "overflow-hidden")}>
        <Fields today={today}>
          <FormField name="contact" label={W.supplier} required>
            <Select defaultValue="">
              <option value="">{words.buying.noSupplier}</option>
              {options(suppliers)}
            </Select>
          </FormField>
          <FormField name="currency" label={words.selling.currency} required>
            <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </FormField>
          <RateInput key={currency} main={main} currency={currency} />
          <GoodsLines
            lines={lines}
            onChange={setLines}
            goods={goods}
            price={{ label: `${C.each}, ${currency}`, of: C.eachOf }}
          />
        </Fields>
        <Save />
      </div>
    </ActionForm>
  );
}
