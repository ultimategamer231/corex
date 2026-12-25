import type * as React from "react";
import { cn } from "../lib/utils";

/**
 * The dark heading of every table: bold white text. Browsers leave backgrounds out when
 * printing, so on paper it becomes dark text above a line.
 */
export const TABLE_HEAD =
  "dark-surface bg-primary-dark font-bold text-white print:border-b-2 print:border-ink print:bg-transparent print:text-ink";

/**
 * Horizontally scrollable table container, focusable so keyboard users can scroll
 * it (WCAG 2.1.1). `label` names the region for screen readers.
 */
export function TableScroll({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative overflow-x-auto rounded-xl border border-primary-dark bg-background",
        className,
      )}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard focusable
      tabIndex={0}
      role="region"
      aria-label={label}
    >
      {children}
    </div>
  );
}

export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <table
      className={cn(
        "striped-rows w-full border-collapse text-[15px] [&_tbody_tr:last-child>td]:border-b-0",
        className,
      )}
      {...props}
    />
  );
}

export function Th({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(TABLE_HEAD, "px-4 py-3 text-left text-sm whitespace-nowrap", className)}
      {...props}
    />
  );
}

export function Td({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      className={cn("border-b border-border-subtle px-4 py-2.5 align-middle", className)}
      {...props}
    />
  );
}
