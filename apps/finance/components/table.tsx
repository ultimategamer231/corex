import { cn } from "@corex/ui/lib/utils";
import type * as React from "react";
import { CARD } from "./card";

/**
 * A table on its own sheet: quiet headings above one dark line, thin lines between the rows
 * and figures that line up. It scrolls sideways by itself, also with the keyboard. `label`
 * names it for screen readers; `head` and `foot` stand still while it scrolls. Which columns
 * show depends on the room of the sheet (`@max-xl:hidden`), which is as small beside the menu
 * on a tablet as on a phone.
 */
export function TableScroll({
  label,
  head,
  foot,
  className,
  children,
}: {
  label: string;
  head?: React.ReactNode;
  foot?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn(CARD, "@container overflow-hidden print:shadow-none", className)}>
      {head}
      <div
        className="relative overflow-x-auto -outline-offset-2"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard focusable
        tabIndex={0}
        role="region"
        aria-label={label}
      >
        {children}
      </div>
      {foot}
    </div>
  );
}

export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <table
      className={cn(
        "w-full border-separate border-spacing-0 text-[15px] leading-[1.4]",
        "[&_tbody:last-child_tr:last-child>td]:border-b-0 [&_td]:border-b [&_td]:border-border",
        "[&_tfoot_td]:bg-surface [&_tfoot_td]:font-semibold [&_tfoot_tr:last-child>td]:border-b-0",
        "[&_tbody_tr]:transition-colors [&_tbody_tr]:duration-100 [&_tbody_tr:hover>td]:bg-surface/70",
        "[&_:is(td,th):first-child]:pl-4 sm:[&_:is(td,th):first-child]:pl-6 [&_:is(td,th):last-child]:pr-4 sm:[&_:is(td,th):last-child]:pr-6",
        className,
      )}
      {...props}
    />
  );
}

/** `numeric`: figures and their heading stand on the right. */
export function Th({
  className,
  numeric,
  ...props
}: React.ComponentProps<"th"> & { numeric?: boolean }) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b border-border-strong px-2.5 py-2.5 text-left align-bottom text-[13px] font-semibold text-muted sm:px-3.5",
        numeric && "text-right",
        className,
      )}
      {...props}
    />
  );
}

export function Td({
  className,
  numeric,
  ...props
}: React.ComponentProps<"td"> & { numeric?: boolean }) {
  return (
    <td
      className={cn(
        "px-2.5 py-[11px] align-middle sm:px-3.5",
        numeric && "text-right whitespace-nowrap",
        className,
      )}
      {...props}
    />
  );
}
