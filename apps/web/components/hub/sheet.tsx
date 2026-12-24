import { cn } from "@corex/ui/lib/utils";
import type * as React from "react";
import { sampleNote, type SheetKind, sheets } from "@/content/hub/sheets";

const justify = { left: "justify-start", right: "justify-end", center: "justify-center" } as const;
const cell =
  "flex min-h-[42px] items-center border-r border-b border-border-subtle px-3 whitespace-nowrap";
const heading = "min-h-7 justify-center bg-surface-muted px-1 text-[13px] text-muted";

/**
 * A spreadsheet drawn in HTML: sharp at every size, and no picture to download. Read by
 * screen readers as one picture. Give it at least 660px and let the parent cut it off.
 */
export function Sheet({
  kind,
  className,
  decorative = false,
}: {
  kind: SheetKind;
  className?: string;
  decorative?: boolean;
}) {
  const sheet = sheets[kind];
  const [selectedRow, selectedColumn] = sheet.selected;
  const last = sheet.rows.length - 1;
  return (
    <div
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": sheet.alt })}
      className={cn(
        "min-w-[660px] overflow-hidden rounded-xl bg-background text-[15px] text-ink tabular-nums shadow-[0_32px_64px_-24px_rgb(5_47_45/0.55)]",
        className,
      )}
    >
      <div className="flex h-11 items-center gap-3 bg-primary-darker px-4 text-sm font-semibold text-white">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <rect width="18" height="18" rx="4" className="fill-accent" />
          <path d="M4 7h10M4 11h10M8 4v10" className="stroke-accent-foreground" strokeWidth="1.6" />
        </svg>
        {sheet.file}
        <span className="ml-auto font-normal text-on-dark-muted">{sampleNote}</span>
      </div>
      <div className="flex h-[38px] items-center border-b border-border text-sm">
        <span className="flex h-full w-16 items-center justify-center border-r border-border font-semibold">
          {String.fromCharCode(65 + selectedColumn)}
          {selectedRow + 2}
        </span>
        <span className="px-3.5 text-muted italic">fx</span>
        <span>{sheet.formula}</span>
      </div>
      <div
        className="grid"
        style={{ gridTemplateColumns: `44px ${sheet.widths}` } as React.CSSProperties}
      >
        <span className={cn(cell, heading)} />
        {sheet.align.map((_, column) => (
          <span
            key={column}
            className={cn(
              cell,
              heading,
              column === selectedColumn && "bg-primary/20 font-bold text-primary-dark",
            )}
          >
            {String.fromCharCode(65 + column)}
          </span>
        ))}
        <span className={cn(cell, heading, "min-h-[58px]")}>1</span>
        <span
          className={cn(cell, "min-h-[58px] text-[21px] font-bold")}
          style={{ gridColumn: "2 / -1" }}
        >
          {sheet.title}
        </span>
        {sheet.rows.map((row, r) => {
          const isHead = r === 0;
          const isTotal = sheet.total && r === last;
          return [
            <span key={`n${r}`} className={cn(cell, heading, "min-h-[42px]")}>
              {r + 2}
            </span>,
            ...row.map((text, c) => {
              const share = !isHead && text.endsWith("%") ? text : null;
              return (
                <span
                  key={`${r}-${c}`}
                  className={cn(
                    cell,
                    "relative isolate",
                    justify[sheet.align[c] ?? "left"],
                    isHead && "bg-primary font-semibold text-white",
                    isTotal && "bg-tint font-bold",
                    !isHead && !isTotal && c === 0 && "font-semibold",
                    text === "Late" && "bg-notice-border font-bold text-warning",
                    r === selectedRow &&
                      c === selectedColumn &&
                      "outline-2 -outline-offset-2 outline-accent",
                  )}
                >
                  {share ? (
                    <span
                      className={cn(
                        "absolute inset-y-0 left-0 -z-10",
                        parseInt(share) < 50 ? "bg-notice-border" : "bg-primary/20",
                      )}
                      style={{ width: share }}
                    />
                  ) : null}
                  {text}
                </span>
              );
            }),
          ];
        })}
      </div>
      <div className="flex h-10 bg-surface-muted text-[13px] text-ink-soft">
        {sheet.tabs.map((tab) => (
          <span
            key={tab}
            className={cn(
              "flex items-center px-4 whitespace-nowrap",
              tab === sheet.tab &&
                "bg-background font-bold text-primary-dark shadow-[inset_0_3px_0_var(--color-accent)]",
            )}
          >
            {tab}
          </span>
        ))}
      </div>
    </div>
  );
}
