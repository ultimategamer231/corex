"use client";

import { Button } from "@corex/ui/components/button";
import { Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { formatMoney, money } from "@corex/core/money";
import { type Invoice, type InvoicePaper, limits, newItem } from "@/lib/invoice/draft";
import { digitsOf, type Sums } from "@/lib/invoice/sums";
import type { BoxName } from "@/lib/invoice/troubles";
import { useWide } from "@/lib/device";
import { Box, Section, useForm } from "./form-parts";

export const signs = { USD: "US$", LRD: "L$" } as const;

/** The items: one open card on a phone, a table on a computer. */
export function ItemBoxes({
  paper,
  sums,
  goTo,
  stopped,
}: {
  paper: InvoicePaper;
  sums: Sums;
  goTo: (box: BoxName) => void;
  /** The box with a fault where the last try stopped; a new object for every try. */
  stopped: { box: BoxName } | null;
}) {
  const { change, fault } = useForm();
  const wide = useWide();
  const { items, currency } = paper.content;
  const [chosen, setChosen] = useState({ i: items.length - 1, after: stopped });
  const parts = (i: number) =>
    (["name", "quantity", "price"] as const).map((p) => `item:${i}:${p}`);
  // The item with a fault opens by itself, so that the cursor can go there. Whatever the
  // person opens after that counts again.
  const faulty = stopped !== chosen.after && /^item:(\d+):/.exec(stopped?.box ?? "")?.[1];
  const open = Math.min(faulty ? Number(faulty) : chosen.i, items.length - 1);
  const choose = (i: number) => setChosen({ i, after: stopped });

  const set = (items: Invoice["items"]) =>
    change({ ...paper, content: { ...paper.content, items } });
  const add = () => {
    set([...items, newItem()]);
    choose(items.length);
    goTo(`item:${items.length}:name`);
  };
  const remove = (i: number) => {
    const rest = items.filter((_, other) => other !== i);
    set(rest.length ? rest : [newItem()]);
    choose(Math.max(0, i - 1));
    goTo(rest.length ? "add-item" : "item:0:name");
  };
  const amount = (i: number) => {
    const cents = sums.amounts[i];
    return cents === null || cents === undefined ? "" : digitsOf(cents);
  };

  return (
    <Section title="Items">
      {wide ? (
        <div role="group" aria-label="Items">
          <div
            aria-hidden="true"
            className="grid grid-cols-[minmax(0,1fr)_68px_88px_84px_44px] gap-2 text-sm font-semibold text-muted"
          >
            <span>Item</span>
            <span>Quantity</span>
            <span>Price ({signs[currency]})</span>
            <span className="text-right">Amount</span>
          </div>
          <ul>
            {items.map((item, i) => {
              const faults = parts(i).flatMap((name) => fault(name) ?? []);
              return (
                <li key={i} className="mt-2">
                  <div className="grid grid-cols-[minmax(0,1fr)_68px_88px_84px_44px] items-center gap-2 tabular-nums">
                    <Box name={`item:${i}:name`} bare={`Item ${i + 1}`} />
                    <Box
                      name={`item:${i}:quantity`}
                      bare={`Quantity of item ${i + 1}`}
                      input="px-2 text-right"
                    />
                    <Box
                      name={`item:${i}:price`}
                      bare={`Price of item ${i + 1}`}
                      input="px-2 text-right"
                    />
                    <b className="text-right text-[15px] [overflow-wrap:anywhere]">{amount(i)}</b>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${item.name || `item ${i + 1}`}`}
                      onClick={() => remove(i)}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </div>
                  {faults.length ? (
                    <p className="mt-1 text-sm font-medium text-danger">{faults.join(" ")}</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <ul>
          {items.map((item, i) =>
            i === open ? (
              <li key={i} className="my-1.5 rounded-xl border-[1.5px] border-primary p-3.5 pb-2">
                <div className="grid grid-cols-2 gap-x-3 gap-y-3">
                  <Box
                    name={`item:${i}:name`}
                    label={`Item ${i + 1}`}
                    className="col-span-2"
                    placeholder="What did you sell?"
                  />
                  <Box name={`item:${i}:quantity`} label="Quantity" />
                  <Box name={`item:${i}:price`} label={`Price (${signs[currency]})`} />
                </div>
                {items.length > 1 || item.name || item.price ? (
                  <div className="mt-2 flex min-h-11 items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => remove(i)}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-semibold text-danger"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      Remove
                    </button>
                    <b className="tabular-nums">
                      {sums.amounts[i] === null || sums.amounts[i] === undefined
                        ? null
                        : formatMoney(money(sums.amounts[i], currency))}
                    </b>
                  </div>
                ) : (
                  <div className="h-1.5" />
                )}
              </li>
            ) : (
              <li key={i} className="border-b border-border-subtle">
                <button
                  type="button"
                  onClick={() => {
                    choose(i);
                    goTo(`item:${i}:name`);
                  }}
                  className="flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 py-2 text-left"
                >
                  <span className="min-w-0">
                    <b className="block [overflow-wrap:anywhere]">{item.name || `Item ${i + 1}`}</b>
                    <span className="block text-sm text-muted tabular-nums">
                      {item.quantity || "0"} × {item.price || "0"}
                    </span>
                    {parts(i).some((name) => fault(name)) ? (
                      <span className="block text-sm font-medium text-danger">
                        Tap to put this right
                      </span>
                    ) : null}
                  </span>
                  <b className="shrink-0 tabular-nums">{amount(i)}</b>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      {items.length < limits.items ? (
        <Button
          variant="outline"
          data-box="add-item"
          className="mt-4 min-h-12 w-full lg:w-auto"
          onClick={add}
        >
          <Plus aria-hidden="true" />
          Add an item
        </Button>
      ) : (
        <p className="mt-4 text-[15px] text-ink-soft">
          One invoice holds {limits.items} items. Make a second invoice for the rest.
        </p>
      )}
    </Section>
  );
}
