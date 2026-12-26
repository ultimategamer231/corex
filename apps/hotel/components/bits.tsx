import { cn } from "@corex/ui/lib/utils";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type * as React from "react";

/** Names on the left, what they are on the right. */
export function Facts({
  rows,
  className,
}: {
  rows: [label: React.ReactNode, value: React.ReactNode][];
  className?: string;
}) {
  return (
    <dl className={cn("-my-1 flex flex-col divide-y divide-border-strong/40", className)}>
      {rows.map(([label, value], i) => (
        <div key={i} className="flex justify-between gap-4 py-2.5">
          <dt className="text-ink-soft">{label}</dt>
          <dd className="text-right font-semibold wrap-anywhere tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A list with a line between the entries; each `li` sets its own space. */
export function Lines({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul
      className={cn("-my-3 flex flex-col divide-y divide-border-strong/40", className)}
      {...props}
    />
  );
}

/** One sentence that explains the page, with an icon. */
export function Note({
  icon,
  className,
  children,
}: {
  icon: React.ReactElement;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex gap-3 rounded-xl bg-surface-muted p-4 text-[15px] text-ink-soft [&_svg]:mt-0.5 [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-primary",
        className,
      )}
    >
      <span aria-hidden="true">{icon}</span>
      <p className="min-w-0">{children}</p>
    </div>
  );
}

export function Tile({
  tone = "tint",
  children,
}: {
  tone?: "tint" | "warn" | "mute";
  children: React.ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-lg [&_svg]:size-5",
        tone === "tint"
          ? "bg-tint text-primary"
          : tone === "warn"
            ? "bg-warning-subtle text-warning"
            : "bg-surface-muted text-ink-soft",
      )}
    >
      {children}
    </span>
  );
}

/** The way back, above the title of a page inside another one. */
export function Back({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="-mt-3 mb-1 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-primary hover:underline"
    >
      <ArrowLeft aria-hidden="true" className="size-[18px]" />
      {children}
    </Link>
  );
}
