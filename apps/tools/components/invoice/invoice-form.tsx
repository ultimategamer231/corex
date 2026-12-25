"use client";

import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { formatMoney, money } from "@corex/core/money";
import { ArrowLeft, Eye } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Choice } from "@/components/choice";
import { Panel, ToolPage } from "@/components/tool-page";
import type { SavedPicture } from "@/lib/draw/open-picture";
import type { Invoice, InvoicePaper, Paper } from "@/lib/invoice/draft";
import { digitsOf, otherCurrency, sums as count } from "@/lib/invoice/sums";
import { hasTwin } from "@/lib/invoice/troubles";
import {
  AddButton,
  Box,
  BusinessPart,
  canAddLine,
  type ChangePaper,
  Extra,
  FormBoxes,
  HowWeCount,
  OwnLines,
  Section,
  useBoxes,
  withLine,
} from "./form-parts";
import { ItemBoxes, signs } from "./item-boxes";

export const currencies = [
  { value: "USD", name: "USD" },
  { value: "LRD", name: "LRD" },
] as const;
const discounts = [
  { value: "percent", name: "Percent" },
  { value: "amount", name: "Amount" },
] as const;

/** The dark bar with the amount, always in sight on a phone. */
export function AmountBar({
  name,
  amount,
  children,
}: {
  name: string;
  amount: string;
  children: ReactNode;
}) {
  return (
    <div className="dark-surface sticky bottom-0 z-10 flex items-center justify-between gap-3 rounded-b-[20px] bg-primary-dark p-4 text-white lg:hidden">
      <p className="min-w-0 text-sm text-on-dark">
        {name}
        <b className="block font-display text-[clamp(17px,6vw,24px)] leading-tight [overflow-wrap:anywhere] text-white tabular-nums">
          {amount}
        </b>
      </p>
      {children}
    </div>
  );
}

/** The boxes of an invoice. On a computer the page itself stands next to them. */
export function InvoiceForm({
  paper,
  papers,
  ready,
  logo,
  onLogo,
  change,
  onNext,
  onList,
  preview,
}: {
  paper: InvoicePaper;
  papers: Paper[];
  /** Until the saved work is there, the boxes wait. */
  ready: boolean;
  logo: SavedPicture | null;
  onLogo: (logo: SavedPicture | null) => void;
  change: ChangePaper;
  onNext: () => void;
  /** Back to the list, when there is one. */
  onList: (() => void) | null;
  preview: ReactNode;
}) {
  const { content } = paper;
  const { currency, discount, tax, other } = content;
  const { form, finished, stopped, goTo, hasFault } = useBoxes(paper, change);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const show = (part: string, box?: string) => {
    setOpened((before) => new Set(before).add(part));
    if (box) goTo(box);
  };
  const sums = useMemo(() => count(content), [content]);
  const set = (part: Partial<Invoice>) => change({ ...paper, content: { ...content, ...part } });

  const sign = signs[currency];
  const minus = (cents: bigint) => (cents > 0n ? `−${digitsOf(cents)}` : null);
  const taxOpen = opened.has("tax") || Boolean(tax.rate || tax.name);
  const notesOpen = opened.has("notes") || Boolean(content.notes);
  const isOpen = (part: string, ...boxes: string[]) => opened.has(part) || hasFault(...boxes);
  const owed = sums.balance >= 0n;
  const amount = formatMoney(money(owed ? sums.balance : -sums.balance, currency));
  const last = owed ? (sums.deposit > 0n ? "Balance due" : "Total") : "To give back";
  const next = () => {
    if (finished()) onNext();
  };

  return (
    <ToolPage title="Make an invoice" trail={[{ name: "Invoices and receipts" }]}>
      <Panel className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,472px)] lg:overflow-hidden">
        <fieldset
          disabled={!ready}
          className="grid min-w-0 grid-cols-1 content-start gap-6 p-4 pb-6 lg:p-8 [&_:is(input,textarea,button)]:scroll-mb-28"
        >
          <legend className="sr-only">Your invoice</legend>
          <FormBoxes form={form}>
            {onList ? (
              <Button
                variant="ghost"
                className="-mb-3 -ml-3 justify-self-start px-3 text-primary"
                onClick={onList}
              >
                <ArrowLeft aria-hidden="true" />
                Your invoices and receipts
              </Button>
            ) : null}
            <BusinessPart first logo={logo} onLogo={onLogo} goTo={goTo} />
            <Section>
              <div className="grid gap-4">
                <Choice
                  label="Currency"
                  options={currencies}
                  value={currency}
                  onChange={(currency) => set({ currency })}
                />
                <div className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-3">
                  <Box
                    name="number"
                    hint={
                      hasTwin(paper, papers) ? (
                        <span className="font-medium text-warning">
                          You have an invoice with this number already.
                        </span>
                      ) : (
                        "Counts up by itself."
                      )
                    }
                  />
                  <Box name="date" />
                  <Box name="due" optional className="max-lg:col-span-2" />
                </div>
              </div>
            </Section>
            <Section title="Customer">
              <div className="grid gap-4">
                <Box name="customer" label="Name" />
                <Box name="details" label="Address or phone" optional />
              </div>
            </Section>
            <ItemBoxes paper={paper} sums={sums} goTo={goTo} stopped={stopped} />
            <Section title="Extras">
              <div className="lg:grid lg:grid-cols-3 lg:gap-4">
                <Extra
                  name={
                    discount.kind === "percent" && sums.discount > 0n
                      ? `Discount, ${discount.value.replace(/[\s%]/g, "")}%`
                      : "Discount"
                  }
                  value={minus(sums.discount)}
                  open={isOpen("discount", "discount")}
                  onOpen={() => show("discount", "discount")}
                >
                  <div className="grid gap-3">
                    <Box
                      name="discount"
                      label={discount.kind === "percent" ? "Discount (%)" : `Discount (${sign})`}
                    />
                    <div role="group" aria-label="Count the discount" className="flex gap-1">
                      {discounts.map(({ value, name }) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={discount.kind === value}
                          onClick={() => set({ discount: { ...discount, kind: value } })}
                          className={cn(
                            "min-h-11 flex-1 cursor-pointer rounded-lg px-2 text-sm font-semibold",
                            discount.kind === value
                              ? "bg-tint text-primary-dark"
                              : "text-ink-soft hover:bg-surface",
                          )}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                </Extra>
                <Extra
                  name="Delivery"
                  value={sums.delivery > 0n ? digitsOf(sums.delivery) : null}
                  open={isOpen("delivery", "delivery")}
                  onOpen={() => show("delivery", "delivery")}
                >
                  <Box name="delivery" label={`Delivery (${sign})`} />
                </Extra>
                <Extra
                  name="Deposit received"
                  value={minus(sums.deposit)}
                  open={isOpen("deposit", "deposit")}
                  onOpen={() => show("deposit", "deposit")}
                >
                  <Box name="deposit" label={`Deposit received (${sign})`} />
                </Extra>
              </div>
              <div className="mt-4 grid gap-4">
                {taxOpen ? (
                  <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-3">
                    <Box name="taxName" label="Name of the tax" placeholder="Goods tax" />
                    <Box name="tax" label="Tax (%)" />
                  </div>
                ) : null}
                <OwnLines goTo={goTo} />
                {notesOpen ? <Box name="notes" optional /> : null}
                <div className="flex flex-wrap gap-2 empty:hidden max-lg:[&>*]:flex-1">
                  {taxOpen ? null : (
                    <AddButton onClick={() => show("tax", "taxName")}>Tax</AddButton>
                  )}
                  {notesOpen ? null : (
                    <AddButton onClick={() => show("notes", "notes")}>Notes</AddButton>
                  )}
                  {canAddLine(paper) ? (
                    <AddButton
                      box="add-line"
                      onClick={() => {
                        change(withLine(paper));
                        goTo(`line:${content.lines.length}:value`);
                      }}
                    >
                      Your own line
                    </AddButton>
                  ) : null}
                </div>
                <div>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
                    <input
                      type="checkbox"
                      className="size-6 shrink-0 accent-primary"
                      checked={other.on}
                      onChange={(event) => {
                        set({ other: { ...other, on: event.target.checked } });
                        if (event.target.checked && !other.rate) goTo("rate");
                      }}
                    />
                    Show the total in {otherCurrency(currency)} too
                  </label>
                  {other.on ? (
                    <Box
                      name="rate"
                      label="Liberian dollars for one US dollar"
                      hint={
                        sums.other
                          ? `Your own rate. That makes ${formatMoney(money(sums.other.amount, sums.other.currency))}.`
                          : "Your own rate."
                      }
                      className="mt-2 lg:max-w-[340px]"
                    />
                  ) : null}
                </div>
              </div>
            </Section>
            <div>
              <HowWeCount />
              <p className="text-sm text-muted">
                Corex does not check these documents. You decide what goes on them.
              </p>
            </div>
          </FormBoxes>
        </fieldset>
        <AmountBar name={last} amount={amount}>
          <Button variant="accent" size="lg" disabled={!ready} onClick={next}>
            <Eye aria-hidden="true" />
            Preview
          </Button>
        </AmountBar>
        <div className="border-l border-border bg-surface p-8 max-lg:hidden">
          <div className="sticky top-6">
            {preview}
            <Button
              variant="accent"
              size="lg"
              className="mt-6 w-full"
              disabled={!ready}
              onClick={next}
            >
              Next: download or send
            </Button>
          </div>
        </div>
      </Panel>
    </ToolPage>
  );
}
