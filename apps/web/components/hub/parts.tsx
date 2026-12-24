"use client";

import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { cn } from "@corex/ui/lib/utils";
import { useId } from "react";

/** An amount as large as its place allows: a long LRD total gets smaller, never cut off. */
export function BigAmount({ children, max }: { children: string; max: string }) {
  return (
    <span className="[container-type:inline-size] block w-full">
      <span
        className="block font-display leading-[1.05] font-extrabold tracking-[-0.045em] whitespace-nowrap tabular-nums"
        style={{ fontSize: `min(${max}, ${(100 / (children.length * 0.62)).toFixed(2)}cqw)` }}
      >
        {children}
      </span>
    </span>
  );
}

/** Two or three choices side by side, one of them on. */
export function Choice<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; name: string; note?: string }[];
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="mb-2 text-[15px] font-semibold">
        {label}
      </p>
      <div className="flex gap-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-h-13 min-w-0 flex-1 cursor-pointer rounded-xl border-[1.5px] px-3.5 font-semibold transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]",
              option.note ? "py-3 text-left" : "text-center",
              option.value === value
                ? "border-primary-dark bg-primary-dark text-white"
                : "border-border-strong bg-background text-ink hover:border-primary",
            )}
          >
            {option.name}
            {option.note ? <BigAmount max="22px">{option.note}</BigAmount> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A number box that also takes "1,500", with its message underneath. */
export function NumberField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Shown when the number cannot be used. */
  error: string | null;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="min-h-[58px] text-[22px] font-semibold tabular-nums"
      />
      {error ? (
        <p id={`${id}-error`} className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// On phones a heading or a few words may take two lines; amounts have no spaces to break at.
const cell =
  "px-4 py-3 text-right whitespace-nowrap max-sm:px-1.5 max-sm:text-[13px] max-sm:whitespace-normal max-sm:last:pr-3";

/** Rows of worked-out numbers. The first column names the row. */
export function NumberTable({
  labelledBy,
  columns,
  rows,
}: {
  labelledBy: string;
  columns: readonly string[];
  rows: string[][];
}) {
  return (
    <div
      role="region"
      aria-labelledby={labelledBy}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard focusable
      tabIndex={0}
      className="overflow-x-auto rounded-2xl border border-border print:overflow-visible"
    >
      <table className="w-full border-collapse text-[15px] tabular-nums">
        <thead>
          <tr className="bg-surface-muted text-ink-soft">
            {columns.map((column, i) => (
              <th
                key={column}
                scope="col"
                className={cn(
                  cell,
                  "text-sm font-semibold",
                  i === 0 && "pl-4 text-left max-sm:pl-3",
                )}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]} className="border-t border-border-subtle">
              {row.map((text, i) =>
                i === 0 ? (
                  <th
                    key={i}
                    scope="row"
                    className={cn(
                      cell,
                      "pl-4 text-left font-semibold whitespace-nowrap! max-sm:pl-3",
                    )}
                  >
                    {text}
                  </th>
                ) : (
                  <td key={i} className={cell}>
                    {text}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
