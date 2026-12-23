import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { cn } from "../lib/utils";

/** Dashboard figure: label, value and optional icon, progress bar and detail. */
export function Stat({
  label,
  value,
  detail,
  icon,
  progress,
  href,
  className,
}: {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  /** Icon element, for example `<Users />`. */
  icon?: React.ReactNode;
  /** 0 to 100: a thin bar under the value, for "collected of billed" figures. */
  progress?: number;
  /** Where the figure comes from; the whole card becomes the link. */
  href?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "@container relative flex min-w-0 flex-col gap-1 rounded-xl border border-border bg-background p-4 md:p-5",
        href && "transition-colors duration-150 hover:border-primary",
        className,
      )}
    >
      <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
        {icon ? (
          <span
            aria-hidden="true"
            className="hidden shrink-0 text-primary @[11rem]:block [&_svg]:size-[18px]"
          >
            {icon}
          </span>
        ) : null}
        {href ? (
          <Link href={href} className="after:absolute after:inset-0 after:rounded-xl">
            {label}
          </Link>
        ) : (
          label
        )}
        {href ? (
          <ChevronRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-muted" />
        ) : null}
      </p>
      {/* The size follows the card's width, so a long amount stays on one line. */}
      <p className="font-display text-[clamp(17px,10.5cqi,26px)] leading-tight font-bold break-words text-ink">
        {value}
      </p>
      {progress === undefined ? null : (
        <div aria-hidden="true" className="my-1 h-2 rounded-full bg-surface-muted">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      )}
      {detail ? <div className="text-sm text-ink-soft">{detail}</div> : null}
    </div>
  );
}
