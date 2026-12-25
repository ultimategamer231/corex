import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import type * as React from "react";

export type Pill = {
  href: string;
  label: string;
  icon?: React.ReactNode;
  count?: number;
  active: boolean;
};

/** Which part of a list is shown, as links; they scroll sideways on a phone. */
export function Pills({ label, items }: { label: string; items: Pill[] }) {
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
      <ul className="flex gap-2 md:flex-wrap">
        {items.map((i) => (
          <li key={i.href} className="shrink-0">
            <Link
              href={i.href}
              scroll={false}
              aria-current={i.active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] px-4 text-[15px] font-semibold whitespace-nowrap",
                i.active
                  ? "border-primary bg-tint text-primary-dark"
                  : "border-border-strong/40 bg-background text-ink-soft hover:border-border-strong",
              )}
            >
              {i.icon}
              {i.label}
              {i.count === undefined ? null : (
                <span className="font-bold tabular-nums">{i.count.toLocaleString("en-US")}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
