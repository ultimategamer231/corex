import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type * as React from "react";

/** The page's one heading, with what a person can do there. */
export function PageHeader({
  title,
  description,
  actions,
  back,
  sign,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** The list this page belongs to. */
  back?: { href: string; label: string };
  /** Its state, beside the heading: "Draft". */
  sign?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {back ? (
          <Link
            href={back.href}
            className="-ml-1 inline-flex min-h-11 min-w-11 items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            {back.label}
          </Link>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[26px] leading-[1.12] font-bold tracking-[-0.01em] text-balance md:text-[32px]">
            {title}
          </h1>
          {sign}
        </div>
        {description ? (
          <p className="mt-1.5 max-w-[720px] text-[15px] text-balance text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2.5">{actions}</div> : null}
    </div>
  );
}
