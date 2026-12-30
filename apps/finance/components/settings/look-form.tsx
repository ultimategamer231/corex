"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { useEffect, useMemo, useRef, useState } from "react";
import { saveLook } from "@/app/(app)/settings/selling-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { PaperSheet } from "@/components/selling/paper-sheet";
import type { InvoiceDoc, Look } from "@/lib/document";
import { paperFor } from "@/lib/paper";
import { smallPhoto } from "@/lib/photo";
import { words } from "@/words";

const W = words.setup.documents;
const COLUMNS = [
  ["show_quantity", W.quantity],
  ["show_price", W.price],
  ["show_tax", W.tax],
] as const;

/** Changes how documents look, with an example beside it that changes at once. */
export function LookForm({ example, logo }: { example: InvoiceDoc; logo: string | null }) {
  const [look, setLook] = useState<Look>(example.paper.look);
  const [picture, setPicture] = useState(logo);
  const [none, setNone] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const made = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (made.current) URL.revokeObjectURL(made.current);
    },
    [],
  );
  const put = (change: Partial<Look>) => setLook((now) => ({ ...now, ...change }));
  const paper = useMemo(
    () => paperFor({ ...example, paper: { ...example.paper, look } }, picture),
    [example, look, picture],
  );

  async function choose() {
    const field = input.current;
    const file = field?.files?.[0];
    if (!field || !file) return;
    const small = await smallPhoto(file, 800);
    if (small !== file) {
      const files = new DataTransfer();
      files.items.add(small);
      field.files = files.files;
    }
    if (made.current) URL.revokeObjectURL(made.current);
    made.current = URL.createObjectURL(small);
    setPicture(made.current);
    setNone(false);
  }
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <ActionForm
        action={saveLook}
        resetOnSuccess={false}
        aria-label={W.title}
        className={`${CARD} p-4 sm:p-6`}
      >
        <input type="hidden" name="no_logo" value={none ? "yes" : ""} />
        <div>
          <p className="mb-1.5 text-sm font-semibold">{W.logo}</p>
          <div className="flex flex-wrap gap-2.5">
            <label className="relative inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border-strong bg-background px-4 font-semibold text-primary transition-colors hover:border-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
              {picture ? W.otherLogo : W.chooseLogo}
              <input
                ref={input}
                type="file"
                name="logo"
                accept="image/png,image/jpeg"
                className="absolute size-11 opacity-0"
                onChange={() => void choose()}
              />
            </label>
            {picture ? (
              <Button
                variant="ghost"
                onClick={() => {
                  if (input.current) input.current.value = "";
                  setPicture(null);
                  setNone(true);
                }}
              >
                {W.noLogo}
              </Button>
            ) : null}
          </div>
          <p className="mt-1.5 text-sm text-muted">{W.logoHint}</p>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-4">
          <FormField name="layout" label={W.layout}>
            <Select
              value={look.layout}
              onChange={(e) => put({ layout: e.target.value as Look["layout"] })}
            >
              {Object.entries(W.layouts).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField name="color" label={W.color}>
            <Input
              type="color"
              value={look.color}
              onChange={(e) => put({ color: e.target.value })}
              className="p-1.5"
            />
          </FormField>
        </div>
        <p className="-mt-2 text-sm text-muted">{W.colorHint}</p>
        <FormField name="invoice_title" label={W.invoiceTitle} hint={W.invoiceTitleHint} required>
          <Input
            maxLength={40}
            value={look.invoice_title}
            onChange={(e) => put({ invoice_title: e.target.value })}
          />
        </FormField>
        <FormField name="tax_number" label={W.taxNumber}>
          <Input
            maxLength={60}
            autoComplete="off"
            value={look.tax_number ?? ""}
            onChange={(e) => put({ tax_number: e.target.value })}
          />
        </FormField>
        <fieldset>
          <legend className="text-sm font-semibold">{W.show}</legend>
          <div className="flex flex-wrap gap-x-6">
            {COLUMNS.map(([name, label]) => (
              <label key={name} className="flex min-h-11 items-center gap-2.5">
                <input
                  type="checkbox"
                  name={name}
                  checked={look[name]}
                  onChange={(e) => put({ [name]: e.target.checked })}
                  className="size-5 accent-primary"
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        {(
          [
            ["invoice_words", W.invoiceWords],
            ["quote_words", W.quoteWords],
            ["receipt_words", W.receiptWords],
          ] as const
        ).map(([name, label]) => (
          <FormField key={name} name={name} label={label}>
            <Textarea
              rows={2}
              maxLength={1000}
              value={look[name] ?? ""}
              onChange={(e) => put({ [name]: e.target.value })}
            />
          </FormField>
        ))}
        <div>
          <SubmitButton>{words.setup.save}</SubmitButton>
        </div>
      </ActionForm>
      <section aria-label={W.preview} className="min-w-0 xl:sticky xl:top-20">
        <p className="mb-2 text-sm font-semibold text-muted">{W.preview}</p>
        <PaperSheet paper={paper} />
      </section>
    </div>
  );
}
