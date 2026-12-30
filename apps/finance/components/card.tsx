import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import type * as React from "react";

/** A white sheet on the page. */
export const CARD = "rounded-xl border border-border bg-background shadow-card";

export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn(CARD, "flex min-w-0 flex-col", className)} {...props} />;
}

/** The heading of a card, with a figure under it or something to press beside it. */
export function CardHead({
  id,
  title,
  figure,
  children,
  line = false,
}: {
  id: string;
  title: string;
  figure?: React.ReactNode;
  children?: React.ReactNode;
  /** A thin line under it, above a list. */
  line?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-4 pb-3 sm:px-6 sm:pt-5",
        line && "border-b border-border",
      )}
    >
      <div className="min-w-0">
        <h2 id={id} className="font-display text-[19px] leading-snug font-bold">
          {title}
        </h2>
        {figure ? (
          <p className="font-display text-[28px] leading-tight font-bold tracking-[-0.015em] sm:text-[34px]">
            {figure}
          </p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** A quiet link beside a heading: "All invoices". */
export function MoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:text-primary-dark hover:decoration-2"
    >
      {children}
    </Link>
  );
}
