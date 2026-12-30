"use client";

import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { FileUp } from "lucide-react";
import { useMemo, useRef, useState, useTransition } from "react";
import { bringIn, lookAtStatement, type Preview } from "@/app/(app)/accounts/bank-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { Working } from "@/components/spinner";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { type ColumnRole, type Columns, ROLES_OF_COLUMNS } from "@/lib/bank/columns";
import { PAGE_ROWS } from "@/lib/pages";
import { type Show, showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.bank;

/** Choose a file, look at what is in it, and bring its lines in. */
export function UploadForm({
  id,
  account,
  currency,
  country,
}: {
  id: string;
  account: string;
  currency: string;
  country: string;
}) {
  const form = useRef<HTMLDivElement>(null);
  const [reading, start] = useTransition();
  const [name, setName] = useState("");
  const [found, setFound] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [columns, setColumns] = useState<Columns | null>(null);
  const show = useMemo(() => showFor(country), [country]);

  function look(chosen: Columns | null) {
    const own = form.current?.closest("form");
    const file = own?.querySelector<HTMLInputElement>('input[type="file"]')?.files?.[0];
    if (!file) return;
    const data = new FormData();
    data.set("file", file);
    data.set("account", account);
    if (chosen && found?.table) {
      data.set("columns", JSON.stringify(chosen));
      data.set("header", found.table.header);
    }
    setName(file.name);
    setError("");
    start(async () => {
      const read = await lookAtStatement(data).catch(() => ({ error: words.status.notSaved }));
      if ("error" in read) {
        setFound(null);
        setError(read.error);
        return;
      }
      setFound(read);
      setColumns(read.table?.columns ?? null);
    });
  }
  const ready = found !== null && found.problem === null && !reading;
  return (
    <ActionForm action={bringIn} resetOnSuccess={false} aria-label={W.upload}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="account" value={account} />
      {found?.table && columns ? (
        <>
          <input type="hidden" name="columns" value={JSON.stringify(columns)} />
          <input type="hidden" name="header" value={found.table.header} />
        </>
      ) : null}
      <div ref={form} className="flex flex-col gap-5">
        <div className={cn(CARD, "flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-6")}>
          <label
            className={cn(
              buttonVariants({ variant: found ? "secondary" : "primary" }),
              "relative cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
            )}
          >
            {reading ? (
              <Working>{W.reading}</Working>
            ) : (
              <>
                <FileUp aria-hidden="true" />
                {name ? W.another : W.choose}
              </>
            )}
            <input
              type="file"
              name="file"
              aria-label={W.choose}
              accept=".xlsx,.csv,.txt,.ofx,.qfx,.xml,.sta,.mt940,.940"
              disabled={reading}
              className="absolute -inset-0.5 cursor-pointer opacity-0"
              onChange={() => {
                setFound(null);
                look(null);
              }}
            />
          </label>
          <p
            role="status"
            className={cn("min-w-0 text-[15px]", error ? "text-danger" : "text-ink-soft")}
          >
            {error || (found ? (found.problem ?? W.looksGood(found.lines.length)) : "")}
            {name && !error ? (
              <span className="block truncate text-sm text-muted">{name}</span>
            ) : null}
          </p>
        </div>
        {found?.table && columns ? (
          <ColumnChoice
            table={found.table}
            columns={columns}
            open={found.problem !== null || found.notice !== null}
            onChange={(next) => {
              setColumns(next);
              look(next);
            }}
          />
        ) : null}
        {ready ? <Found found={found} show={show} currency={currency} /> : null}
        {ready ? (
          <div>
            <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
              {W.save}
            </SubmitButton>
          </div>
        ) : null}
      </div>
    </ActionForm>
  );
}

/** One question for each column of the file. Closed when Corex found them by itself. */
function ColumnChoice({
  table,
  columns,
  open,
  onChange,
}: {
  table: NonNullable<Preview["table"]>;
  columns: Columns;
  open: boolean;
  onChange: (columns: Columns) => void;
}) {
  const [shown, setShown] = useState(false);
  return (
    <details className={CARD} open={open || shown} onToggle={(e) => setShown(e.currentTarget.open)}>
      <summary className="flex min-h-13 cursor-pointer items-center px-4 font-display text-[17px] font-bold sm:px-6">
        {W.columnsTitle}
      </summary>
      <div className="border-t border-border px-4 pt-3 pb-5 sm:px-6">
        <p className="text-[15px] text-muted">{W.columnsAbout}</p>
        <ul className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {table.heads.map((head, i) => (
            <li key={`${head}-${i}`} className="min-w-0">
              <label className="block text-sm font-medium" htmlFor={`column-${i}`}>
                {head}
              </label>
              <Select
                id={`column-${i}`}
                className="mt-1.5"
                value={columns.roles[i] ?? "none"}
                onChange={(e) =>
                  onChange({
                    ...columns,
                    roles: columns.roles.map((r, at) => {
                      const role = e.target.value as ColumnRole;
                      if (at === i) return role;
                      // Only what something was for can be in several columns.
                      return role !== "text" && role !== "none" && r === role ? "none" : r;
                    }),
                  })
                }
              >
                {ROLES_OF_COLUMNS.map((role) => (
                  <option key={role} value={role}>
                    {W.roles[role]}
                  </option>
                ))}
              </Select>
              {table.first[i] ? (
                <p className="mt-1 truncate text-sm text-muted">{W.example(table.first[i])}</p>
              ) : null}
            </li>
          ))}
          <li>
            <label className="block text-sm font-medium" htmlFor="column-order">
              {W.order}
            </label>
            <Select
              id="column-order"
              className="mt-1.5"
              value={columns.order}
              onChange={(e) => onChange({ ...columns, order: e.target.value as Columns["order"] })}
            >
              {Object.entries(W.orders).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </li>
        </ul>
      </div>
    </details>
  );
}

/** What the file says, before anything of it is kept. */
function Found({ found, show, currency }: { found: Preview; show: Show; currency: string }) {
  const { first, ...pages } = useLocalPages(found.lines.length);
  const days = found.lines.map((l) => l.day).sort();
  const sum = (sign: number) =>
    found.lines.reduce((s, l) => (Math.sign(l.amount) === sign ? s + Math.abs(l.amount) : s), 0);
  const figures: [string, string][] = [
    ...(found.opening === null
      ? []
      : ([[W.before, show.money(found.opening, currency)]] as [string, string][])),
    [W.sumIn, show.money(sum(1), currency)],
    [W.sumOut, show.money(sum(-1), currency)],
    ...(found.closing === null
      ? []
      : ([[W.after, show.money(found.closing, currency)]] as [string, string][])),
  ];
  return (
    <>
      {found.notice ? (
        <p className="border-wait-edge rounded-[9px] border bg-warning-subtle px-4 py-3 text-warning">
          {found.notice}
        </p>
      ) : null}
      {found.leftOut.length > 0 ? (
        <div className="text-[15px] text-ink-soft">
          <p>{W.leftOut(found.leftOut.length)}</p>
          <ul className="list-disc pl-5">
            {found.leftOut.map((l) => (
              <li key={l.line}>{W.row(l.line, l.why)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {found.needsOpening ? (
        <div className={cn(CARD, "max-w-xl p-4 sm:p-6")}>
          <FormField name="opening" label={W.before} hint={W.beforeHint} required>
            <Input inputMode="decimal" autoComplete="off" />
          </FormField>
        </div>
      ) : null}
      <TableScroll
        label={W.looksGood(found.lines.length)}
        head={
          <div className="border-b border-border px-4 py-4 sm:px-6">
            <p className="text-[15px] text-muted">
              {W.between(show.day(days[0] ?? ""), show.day(days.at(-1) ?? ""))}
            </p>
            <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-2">
              {figures.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd className="font-display text-lg font-bold">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        }
        foot={
          pages.pages > 1 ? (
            <div className="flex justify-end border-t border-border px-3 py-1.5">
              <LocalPages label={W.upload} {...pages} />
            </div>
          ) : null
        }
      >
        <Table>
          <thead>
            <tr>
              <Th>{W.date}</Th>
              <Th>{W.what}</Th>
              <Th numeric>{W.amount}</Th>
            </tr>
          </thead>
          <tbody>
            {found.lines.slice(first, first + PAGE_ROWS).map((l, i) => (
              <tr key={first + i}>
                <Td className="whitespace-nowrap">{show.shortDay(l.day)}</Td>
                <Td className="min-w-32 break-words">{l.text}</Td>
                <Td numeric>{show.money(l.amount, currency)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
    </>
  );
}
