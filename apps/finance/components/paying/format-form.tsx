"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { ArrowUp, Plus, X } from "lucide-react";
import { useState } from "react";
import { saveFormat } from "@/app/(app)/paying/actions";
import { FormField, useFormResult } from "@/components/action-form";
import { Tick } from "@/components/closing/tick";
import { DialogForm } from "@/components/settings/dialog-form";
import {
  PAY_FIELDS,
  type PayColumn,
  type PayField,
  type PayFormat,
  SEPARATORS,
} from "@/lib/pay/format";
import { words } from "@/words";

const W = words.paying.setup;
type Row = PayColumn & { key: number };

/** The columns of the file for one account, in the order the bank wants them. */
export function FormatDialog({
  account,
  format,
}: {
  account: { id: string; name: string };
  format: PayFormat;
}) {
  return (
    <DialogForm
      action={saveFormat}
      button={words.paying.edit}
      named={account.name}
      small
      title={W.editFile(account.name)}
      about={W.fileAbout}
    >
      <FormatFields account={account.id} format={format} />
    </DialogForm>
  );
}

function FormatFields({ account, format }: { account: string; format: PayFormat }) {
  const [kind, setKind] = useState(format.kind);
  const [list, setList] = useState<Row[]>(() => format.columns.map((c, key) => ({ ...c, key })));
  const change = (key: number, now: Partial<PayColumn>) =>
    setList((all) => all.map((c) => (c.key === key ? { ...c, ...now } : c)));
  const error = useFormResult().fieldErrors?.columns;
  return (
    <>
      <input type="hidden" name="account" value={account} />
      <input
        type="hidden"
        name="columns"
        value={JSON.stringify(list.map(({ key: _key, ...c }) => c))}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="kind" label={W.kind} required>
          <Select value={kind} onChange={(e) => setKind(e.target.value === "csv" ? "csv" : "xlsx")}>
            {Object.entries(W.kinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        {kind === "csv" ? (
          <FormField name="separator" label={W.separator} required>
            <Select defaultValue={format.separator}>
              {SEPARATORS.map((s) => (
                <option key={s} value={s}>
                  {W.separators[s]}
                </option>
              ))}
            </Select>
          </FormField>
        ) : null}
      </div>
      {kind === "csv" ? (
        <Tick name="titles" checked={format.with_titles}>
          {W.titles}
        </Tick>
      ) : null}
      <ol className="flex flex-col gap-3">
        {list.map((c, i) => (
          <li key={c.key} className="rounded-lg border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">{W.column(i + 1)}</span>
              <span className="flex">
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={i === 0}
                  aria-label={W.up(i + 1)}
                  onClick={() =>
                    setList((all) => {
                      const next = [...all];
                      next.splice(i - 1, 0, ...next.splice(i, 1));
                      return next;
                    })
                  }
                >
                  <ArrowUp aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={list.length === 1}
                  aria-label={W.removeColumn(i + 1)}
                  onClick={() => setList((all) => all.filter((x) => x.key !== c.key))}
                >
                  <X aria-hidden="true" />
                </Button>
              </span>
            </div>
            <div className="mt-1 grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                {W.field}
                <Select
                  value={c.field}
                  onChange={(e) => change(c.key, { field: e.target.value as PayField, title: "" })}
                >
                  {PAY_FIELDS.map((f) => (
                    <option key={f} value={f}>
                      {W.fields[f]}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                {W.name}
                <Input
                  maxLength={60}
                  autoComplete="off"
                  value={c.title}
                  placeholder={W.fields[c.field]}
                  onChange={(e) => change(c.key, { title: e.target.value })}
                />
              </label>
              {c.field === "text" ? (
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  {W.text}
                  <Input
                    maxLength={60}
                    autoComplete="off"
                    value={c.text}
                    onChange={(e) => change(c.key, { text: e.target.value })}
                  />
                </label>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {error ? <p className="text-sm font-medium text-danger">{error}</p> : null}
      <div>
        <Button
          variant="secondary"
          size="sm"
          disabled={list.length >= 30}
          onClick={() =>
            setList((all) => [
              ...all,
              {
                key: Math.max(...all.map((c) => c.key)) + 1,
                field: "reference",
                title: "",
                text: "",
              },
            ])
          }
        >
          <Plus aria-hidden="true" />
          {W.addColumn}
        </Button>
      </div>
    </>
  );
}
