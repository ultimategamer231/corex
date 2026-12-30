"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import { CARD } from "@/components/card";
import { PAGE_ROWS } from "@/lib/pages";
import { words } from "@/words";

const W = words.starting;
const KEY =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold text-primary transition-colors hover:bg-tint disabled:invisible";

/** One field of a row. Its name is said for every row; on a phone it also stands above it. */
export type Field<T> = {
  name: keyof T & string;
  label: string;
  type?: "text" | "date" | "amount";
  options?: { value: string; label: string }[];
  width: string;
  /** Not every row has this field. */
  show?: (row: T) => boolean;
};

/** Rows to fill in, ten at a time, however many a file brought (FIN-94). */
export function Rows<T extends { key: string }>({
  label,
  rows,
  fields,
  problems,
  checked,
  onChange,
  make,
  note,
}: {
  label: string;
  rows: T[];
  fields: Field<T>[];
  problems: Map<string, string>;
  /** Problems are said after the first try, not while somebody still types. */
  checked: boolean;
  onChange: (rows: T[]) => void;
  make: (key: string) => T;
  /** Something about a row above its fields. */
  note?: (row: T) => React.ReactNode;
}) {
  const [asked, setPage] = useState(1);
  const [made, setMade] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_ROWS));
  const page = Math.min(asked, pages);
  const first = (page - 1) * PAGE_ROWS;
  const put = (key: string, name: string, value: string) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, [name]: value } : r)));
  const used = fields.filter((f) => !f.show || rows.some(f.show));
  return (
    <div className={cn(CARD, "overflow-hidden")} role="group" aria-label={label}>
      <div
        aria-hidden="true"
        className="flex gap-2 border-b border-border bg-surface px-4 py-2.5 text-sm font-semibold text-ink-soft max-lg:hidden"
      >
        {used.map((f) => (
          <span key={f.name} className={cn(f.width, f.type === "amount" && "text-right")}>
            {f.label}
          </span>
        ))}
        <span className="w-11 shrink-0" />
      </div>
      <ul className="divide-y divide-border">
        {rows.slice(first, first + PAGE_ROWS).map((row, i) => {
          const n = first + i + 1;
          const problem = checked ? problems.get(row.key) : undefined;
          return (
            <li key={row.key} className={cn("px-4 py-3", problem && "bg-danger-subtle")}>
              {note?.(row)}
              <div className="grid grid-cols-2 gap-2 lg:flex lg:items-center">
                {used.map((f) => {
                  if (f.show && !f.show(row))
                    return <span key={f.name} className={cn(f.width, "max-lg:hidden")} />;
                  const common = {
                    "aria-label": W.inRow(f.label, n),
                    "aria-invalid": problem ? true : undefined,
                    "aria-describedby": problem ? `${row.key}-problem` : undefined,
                    value: String(row[f.name] ?? ""),
                  };
                  return (
                    <div
                      key={f.name}
                      className={cn("min-w-0", f.width, f.options && "max-lg:col-span-2")}
                    >
                      <span aria-hidden="true" className="mb-1 block text-sm font-medium lg:hidden">
                        {f.label}
                      </span>
                      {f.options ? (
                        <Select {...common} onChange={(e) => put(row.key, f.name, e.target.value)}>
                          <option value="">{words.money.choose}</option>
                          {f.options.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Input
                          {...common}
                          type={f.type === "date" ? "date" : "text"}
                          inputMode={f.type === "amount" ? "decimal" : undefined}
                          autoComplete="off"
                          maxLength={120}
                          className={cn(f.type === "amount" && "text-right tabular-nums")}
                          onChange={(e) => put(row.key, f.name, e.target.value)}
                        />
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  aria-label={W.remove(n)}
                  onClick={() => onChange(rows.filter((r) => r.key !== row.key))}
                  className="grid size-11 shrink-0 place-items-center self-end rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-ink max-lg:col-start-2 max-lg:justify-self-end"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </div>
              {problem ? (
                <p id={`${row.key}-problem`} className="mt-1.5 text-sm font-medium text-danger">
                  {problem}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-4 py-1.5">
        <button
          type="button"
          onClick={() => {
            onChange([...rows, make(`new-${made}`)]);
            setMade(made + 1);
            setPage(Math.ceil((rows.length + 1) / PAGE_ROWS));
          }}
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline"
        >
          <Plus className="size-[18px]" aria-hidden="true" />
          {W.addRow}
          <span className="sr-only">{`: ${label}`}</span>
        </button>
        {pages > 1 ? (
          <nav aria-label={words.lists.pages(label)} className="flex items-center gap-1">
            <button
              type="button"
              className={KEY}
              disabled={page === 1}
              aria-label={words.lists.previous}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <span role="status" className="text-sm text-ink-soft tabular-nums">
              {words.lists.pageOf(page, pages)}
            </span>
            <button
              type="button"
              className={KEY}
              disabled={page === pages}
              aria-label={words.lists.next}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </nav>
        ) : null}
      </div>
    </div>
  );
}
