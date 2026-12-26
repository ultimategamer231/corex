"use client";

import { Button } from "@corex/ui/components/button";
import { formatMoney, money } from "@corex/core/money";
import { ArrowLeft, Eye } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Choice } from "@/components/choice";
import { Panel, ToolPage } from "@/components/tool-page";
import { waysOfPayment } from "@/content/invoices";
import type { SavedPicture } from "@/lib/draw/open-picture";
import { type Paper, type Receipt, receiptSums, type ReceiptPaper } from "@/lib/invoice/draft";
import { typedAmount } from "@/lib/invoice/sums";
import { hasTwin } from "@/lib/invoice/troubles";
import { amountInWords } from "@/lib/invoice/words";
import {
  AddButton,
  Box,
  BusinessPart,
  canAddLine,
  type ChangePaper,
  FormBoxes,
  OwnLines,
  Section,
  useBoxes,
  useExtras,
  withLine,
} from "./form-parts";
import { currencies } from "./invoice-form";
import { signs } from "./item-boxes";

const ways = waysOfPayment.map((way) => ({ value: way as string, name: way }));

/** The boxes of a receipt. Made from an invoice, only the amount and the way are left to do. */
export function ReceiptForm({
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
  paper: ReceiptPaper;
  papers: Paper[];
  ready: boolean;
  logo: SavedPicture | null;
  onLogo: (logo: SavedPicture | null) => void;
  change: ChangePaper;
  onNext: () => void;
  onList: (() => void) | null;
  preview: ReactNode;
}) {
  const { content } = paper;
  const { currency, invoice } = content;
  // The invoice brought the business along. When its name is missing the part stays open here.
  const [withBusiness] = useState(() => !paper.content.invoice || !paper.business.name.trim());
  const { form, finished, goTo } = useBoxes(paper, change);
  const extras = useExtras({ details: Boolean(content.details) });
  const { amount, left } = useMemo(() => receiptSums(content), [content]);
  const set = (part: Partial<Receipt>) => change({ ...paper, content: { ...content, ...part } });
  const counted = invoice?.currency === currency;
  const from = papers.find(({ id }) => id === invoice?.id);
  const about = from?.content.number || content.reason;
  const show = (cents: bigint) => formatMoney(money(cents < 0n ? -cents : cents, currency));

  return (
    <ToolPage
      title={
        invoice
          ? `Receipt for ${from ? `invoice ${about}` : about || "an invoice"}`
          : "Make a receipt"
      }
      trail={[{ name: "Invoices and receipts" }]}
    >
      <Panel className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,472px)] lg:overflow-hidden">
        <fieldset
          disabled={!ready}
          className="grid min-w-0 grid-cols-1 content-start gap-5 p-4 pb-6 lg:p-8"
        >
          <legend className="sr-only">Your receipt</legend>
          <FormBoxes form={form}>
            {onList ? (
              <Button
                variant="ghost"
                className="-mb-2 -ml-3 justify-self-start px-3 text-primary"
                onClick={onList}
              >
                <ArrowLeft aria-hidden="true" />
                Your invoices and receipts
              </Button>
            ) : null}
            {invoice ? (
              <p className="rounded-xl bg-tint p-4 text-[15px] leading-snug text-primary-dark">
                We took everything from the invoice. Check the amount, choose how it was paid, and
                you are done.
              </p>
            ) : null}
            {withBusiness ? (
              <div className="border-b border-border pb-5">
                <BusinessPart first logo={logo} onLogo={onLogo} goTo={goTo} />
              </div>
            ) : null}
            <Choice
              label="Paid in"
              options={currencies}
              value={currency}
              onChange={(next) => {
                if (next === currency) return;
                // An amount never changes its currency by a tap (TOOL-10).
                if (!invoice) set({ currency: next });
                else
                  set({
                    currency: next,
                    amount: next === invoice.currency ? typedAmount(BigInt(invoice.due)) : "",
                    left: "",
                  });
              }}
            />
            <Box
              name="amount"
              label={`Amount received (${signs[currency]})`}
              input="min-h-14 text-[21px] font-semibold"
              hint={amount > 0n ? amountInWords(amount, currency) : undefined}
            />
            <Choice
              label="How was it paid?"
              options={ways}
              value={content.way}
              onChange={(way) => set({ way })}
              className="lg:grid-cols-3"
            />
            <Box name="reference" optional />
            <div className="grid grid-cols-2 gap-3">
              <Box
                name="number"
                label="Receipt number"
                hint={
                  hasTwin(paper, papers) ? (
                    <span className="font-medium text-warning">
                      You have a receipt with this number already.
                    </span>
                  ) : undefined
                }
              />
              <Box name="date" />
            </div>
            <Box name="from" />
            {extras.isOpen("details") ? (
              <Box name="details" label="Address or phone" optional />
            ) : null}
            <Box name="reason" placeholder="School uniforms" />
            <Box name="receivedBy" />
            <OwnLines goTo={goTo} />
            <div className="flex flex-wrap gap-2 empty:hidden max-lg:[&>*]:flex-1">
              {extras.isOpen("details") ? null : (
                <AddButton
                  onClick={() => {
                    extras.open("details");
                    goTo("details");
                  }}
                >
                  Address or phone
                </AddButton>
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
            <Section>
              {counted && left !== null ? (
                <p className="flex min-h-11 items-center justify-between gap-3">
                  <span>{left < 0n ? "To give back" : "Balance left"}</span>
                  <b className="tabular-nums">{show(left)}</b>
                </p>
              ) : (
                <Box name="left" label={`Balance left (${signs[currency]})`} optional />
              )}
            </Section>
            <p className="text-sm text-muted">
              Corex does not check these documents. You decide what goes on them.
            </p>
            <Button
              variant="accent"
              size="lg"
              className="w-full lg:hidden"
              onClick={() => {
                if (finished()) onNext();
              }}
            >
              <Eye aria-hidden="true" />
              Preview the receipt
            </Button>
          </FormBoxes>
        </fieldset>
        <div className="border-l border-border bg-surface p-8 max-lg:hidden">
          <div className="sticky top-6">
            {preview}
            <Button
              variant="accent"
              size="lg"
              className="mt-6 w-full"
              disabled={!ready}
              onClick={() => {
                if (finished()) onNext();
              }}
            >
              Next: download or send
            </Button>
          </div>
        </div>
      </Panel>
    </ToolPage>
  );
}
