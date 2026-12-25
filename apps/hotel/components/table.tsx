import { TABLE_HEAD } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import type * as React from "react";

// One table look for the whole hotel: a visible frame, the dark head of every Corex table,
// every second row light, a line under every row and a heavier line above the total. In a Panel the table runs from edge to edge.
const LINE = "border-border-strong/40";
const CELLS =
  "striped-rows w-full border-collapse text-[15px] [&_tbody_tr:last-child>td]:border-b-0 [&_td:first-child]:pl-5 [&_th:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th:last-child]:pr-5";

/**
 * A table that can scroll sideways by itself, also with the keyboard. `label` names it for
 * screen readers. `bare` inside a Panel, which already has a frame.
 */
export function HotelTable({
  label,
  bare = false,
  className,
  children,
}: {
  label: string;
  bare?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative overflow-x-auto bg-background",
        bare ? "-mx-5 border-y last:-mb-5 last:rounded-b-xl last:border-b-0" : "rounded-xl border",
        LINE,
        className,
      )}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard focusable
      tabIndex={0}
      role="region"
      aria-label={label}
    >
      <table className={CELLS}>{children}</table>
    </div>
  );
}

export type Column =
  | string
  | {
      label: string;
      right?: boolean;
      hidden?: boolean;
      /** Left out on a phone; the row says it in another cell. */
      wide?: boolean;
    };
/** For the cells under a `wide` column. */
export const WIDE = "max-md:hidden";

/** The head; a hidden column still has its name for screen readers. */
export function Head({ columns }: { columns: Column[] }) {
  return (
    <thead>
      <tr className={TABLE_HEAD}>
        {columns.map((column) => {
          const c = typeof column === "string" ? { label: column } : column;
          return (
            <th
              key={c.label}
              scope="col"
              className={cn(
                "px-4 py-2.5 text-left text-sm whitespace-nowrap",
                "right" in c && c.right && "text-right",
                "wide" in c && c.wide && WIDE,
              )}
            >
              {"hidden" in c && c.hidden ? <span className="sr-only">{c.label}</span> : c.label}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

export function Cell({
  right,
  className,
  ...props
}: React.ComponentProps<"td"> & { right?: boolean }) {
  return (
    <td
      className={cn(
        "border-b px-4 py-2.5 align-middle",
        LINE,
        right && "text-right tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

/** The line under everything: its name, then one figure for each column after it. */
export function Total({ cells, span = 1 }: { cells: React.ReactNode[]; span?: number }) {
  return (
    <tfoot>
      <tr>
        {cells.map((cell, i) => (
          <td
            key={i}
            colSpan={i === 0 ? span : undefined}
            className={cn(
              "border-t-2 border-border-strong bg-surface px-4 py-3 font-bold",
              i > 0 && "text-right tabular-nums",
            )}
          >
            {cell}
          </td>
        ))}
      </tr>
    </tfoot>
  );
}
